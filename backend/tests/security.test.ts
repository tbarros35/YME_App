import { describe, it, expect, vi } from 'vitest';
import { signFileUrl, verifyFileSignature, signUploadUrlsDeep, isUploadPath } from '../src/lib/fileUrls';
import { validatePasswordStrength } from '../src/lib/password';
import { detectFileType, resolveUploadPath } from '../src/middlewares/upload';
import { computeAvailable } from '../src/services/wallet.service';
import { buildIcs } from '../src/services/calendar.service';
import {
  requireWalletPermission,
  requireWalletReviewPermission,
  requireSadPermission,
  requireCalendarCreatePermission,
  canCreateAnyCalendarEvent,
} from '../src/middlewares/auth';

const mockRes = () => {
  const res: any = {};
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
};

const user = (over: Record<string, unknown> = {}) => ({
  id: 'u1',
  email: 'a@yme.pt',
  fullName: 'A',
  role: 'MEMBER',
  departmentId: 'd',
  departmentName: 'Digital Development',
  position: 'Junior Consultant',
  taskgroups: [] as string[],
  ...over,
});

const runMiddleware = (mw: any, u: any, body: any = {}) => {
  const next = vi.fn();
  const res = mockRes();
  mw({ user: u, body }, res, next);
  return { allowed: next.mock.calls.length === 1, status: res.status.mock.calls[0]?.[0] };
};

describe('URLs assinados de ficheiros', () => {
  const path = '/uploads/sad/sad_123.pdf';

  it('aceita uma assinatura válida', () => {
    const url = new URL(signFileUrl(path), 'https://app.yme.pt');
    expect(verifyFileSignature(path, url.searchParams.get('exp'), url.searchParams.get('sig'))).toBe(true);
  });

  it('recusa assinatura de outro ficheiro, adulterada ou em falta', () => {
    const url = new URL(signFileUrl(path), 'https://app.yme.pt');
    const exp = url.searchParams.get('exp');
    const sig = url.searchParams.get('sig')!;
    expect(verifyFileSignature('/uploads/sad/outro.pdf', exp, sig)).toBe(false);
    expect(verifyFileSignature(path, exp, sig.slice(0, -2) + 'xx')).toBe(false);
    expect(verifyFileSignature(path, undefined, undefined)).toBe(false);
    expect(verifyFileSignature(path, String(Number(exp) + 3600), sig)).toBe(false);
  });

  it('recusa links expirados', () => {
    const url = new URL(signFileUrl(path, Date.now() - 10 * 3600 * 1000), 'https://app.yme.pt');
    expect(verifyFileSignature(path, url.searchParams.get('exp'), url.searchParams.get('sig'))).toBe(false);
  });

  it('assina recursivamente as respostas sem tocar em datas nem noutros campos', () => {
    const date = new Date();
    const out: any = signUploadUrlsDeep({ a: [{ reportPdfUrl: path, createdAt: date }], name: 'x' });
    expect(out.a[0].reportPdfUrl).toMatch(/^\/uploads\/sad\/sad_123\.pdf\?exp=\d+&sig=/);
    expect(out.a[0].createdAt).toBe(date);
    expect(out.name).toBe('x');
  });

  it('não aceita caminhos com path traversal', () => {
    expect(isUploadPath('/uploads/sad/../../etc/passwd')).toBe(false);
    expect(resolveUploadPath('/uploads/sad/../../etc/passwd')).toBeNull();
    expect(resolveUploadPath('/uploads/outra/x.pdf')).toBeNull();
  });
});

describe('Política de palavras-passe', () => {
  it('rejeita passwords curtas, comuns ou com o email', () => {
    expect(validatePasswordStrength('Yme2026!12')).toBeNull();
    expect(validatePasswordStrength('curta1!')).not.toBeNull();
    expect(validatePasswordStrength('password123')).not.toBeNull();
    expect(validatePasswordStrength('aaaaaaaaaaaa')).not.toBeNull();
    expect(validatePasswordStrength('tiago.barros2026', 'tiago.barros@yme.pt')).not.toBeNull();
    expect(validatePasswordStrength('soletrasminusculas')).not.toBeNull();
  });
});

describe('Validação do conteúdo dos ficheiros (magic bytes)', () => {
  it('identifica PDF, PNG, JPEG e WEBP e rejeita o resto', () => {
    expect(detectFileType(Buffer.from('%PDF-1.7 ...'))).toBe('pdf');
    expect(detectFileType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]))).toBe('png');
    expect(detectFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(detectFileType(Buffer.from('RIFF\x00\x00\x00\x00WEBPVP8 ', 'latin1'))).toBe('webp');
    expect(detectFileType(Buffer.from('<html><script>alert(1)</script>'))).toBeNull();
  });
});

describe('Carteira', () => {
  it('saldo disponível desconta os pedidos pendentes', () => {
    expect(computeAvailable(20, 15)).toBe(5);
    expect(computeAvailable(20.1, 0.2)).toBe(19.9);
    expect(computeAvailable(10, 10)).toBe(0);
  });
});

describe('Permissões', () => {
  it('gestão de saldos: só Admin ou Head/Manager de Legal & Finance', () => {
    expect(runMiddleware(requireWalletPermission, user({ role: 'ADMIN' })).allowed).toBe(true);
    expect(runMiddleware(requireWalletPermission, user({ departmentName: 'Legal & Finance', position: 'Head' })).allowed).toBe(true);
    expect(runMiddleware(requireWalletPermission, user({ departmentName: 'Legal & Finance', position: 'Junior Consultant' })).status).toBe(403);
    expect(runMiddleware(requireWalletPermission, user({ position: 'Head' })).status).toBe(403);
  });

  it('revisão de pedidos de saldo: Admin ou qualquer membro de Legal & Finance', () => {
    expect(runMiddleware(requireWalletReviewPermission, user({ departmentName: 'Legal & Finance' })).allowed).toBe(true);
    expect(runMiddleware(requireWalletReviewPermission, user()).status).toBe(403);
  });

  it('SAD: só RH ou Admin', () => {
    expect(runMiddleware(requireSadPermission, user({ departmentName: 'Human Resources' })).allowed).toBe(true);
    expect(runMiddleware(requireSadPermission, user({ role: 'DIRECTOR' })).status).toBe(403);
  });

  it('calendário: cada grupo só cria a sua categoria', () => {
    expect(runMiddleware(requireCalendarCreatePermission, user({ role: 'ADMIN' }), { category: 'GENERAL_ASSEMBLY' }).allowed).toBe(true);
    expect(runMiddleware(requireCalendarCreatePermission, user({ departmentName: 'Human Resources' }), { category: 'HR_ACTIVITY' }).allowed).toBe(true);
    expect(runMiddleware(requireCalendarCreatePermission, user({ departmentName: 'Human Resources' }), { category: 'OPEN_DAY' }).status).toBe(403);
    expect(runMiddleware(requireCalendarCreatePermission, user({ taskgroups: ['CSR'] }), { category: 'CSR_ACTIVITY' }).allowed).toBe(true);
    expect(runMiddleware(requireCalendarCreatePermission, user(), { category: 'OTHER' }).status).toBe(403);
    expect(canCreateAnyCalendarEvent(user({ taskgroups: ['Partnerships'] }) as any)).toBe(true);
    expect(canCreateAnyCalendarEvent(user() as any)).toBe(false);
  });
});

describe('Feed de calendário (.ics)', () => {
  it('gera um VCALENDAR válido com texto escapado', () => {
    const ics = buildIcs([
      {
        id: 'e1',
        title: 'Reunião; geral, Q1',
        description: 'linha1\nlinha2',
        category: 'GENERAL_MEETING',
        startTime: new Date('2026-12-10T18:00:00Z'),
        endTime: new Date('2026-12-10T20:00:00Z'),
        location: 'Sala 1',
        reminderSentAt: null,
        createdAt: new Date(),
      },
    ] as any);
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics).toContain('SUMMARY:Reunião\\; geral\\, Q1');
    expect(ics).toContain('DESCRIPTION:linha1\\nlinha2');
    expect(ics).toContain('DTSTART:20261210T180000Z');
    expect(ics.trim().endsWith('END:VCALENDAR')).toBe(true);
  });
});
