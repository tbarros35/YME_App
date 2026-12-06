/**
 * MIGRAÇÃO DE SEGURANÇA (correr uma vez em produção)
 *
 * As contas importadas antes desta versão tinham passwords provisórias no formato
 * "Yme2026!" + 4 dígitos (apenas 9000 combinações). Este script:
 *   1. invalida essas passwords provisórias (contas com mustChangePassword = true);
 *   2. termina as sessões dessas contas;
 *   3. envia a cada membro um link de ativação de uso único (válido 72h).
 *
 * Uso (dentro do contentor do backend):
 *   npx tsx scripts/reissue_activation_links.ts           -> só lista (dry-run)
 *   npx tsx scripts/reissue_activation_links.ts --send    -> aplica e envia emails
 */
import crypto from 'crypto';
import { prisma } from '../src/config/prisma';
import { hashPassword } from '../src/lib/password';
import { PasswordTokenService } from '../src/services/passwordToken.service';
import { EmailService } from '../src/services/email.service';
import { AuditService } from '../src/services/audit.service';

async function main() {
  const send = process.argv.includes('--send');
  const users = await prisma.user.findMany({
    where: { mustChangePassword: true, isActive: true },
    include: { department: true },
    orderBy: { fullName: 'asc' },
  });

  console.log(`Contas com password provisória: ${users.length}`);
  if (!send) {
    users.forEach((u) => console.log(` - ${u.fullName} <${u.email}>`));
    console.log('\nDry-run. Corre novamente com --send para invalidar as passwords e enviar os links.');
    return;
  }
  if (!EmailService.isConfigured()) {
    console.warn('⚠️  SMTP não configurado: os links serão apenas mostrados aqui. Partilha-os em privado com cada membro.');
  }

  let sent = 0;
  for (const u of users) {
    await prisma.user.update({
      where: { id: u.id },
      data: {
        passwordHash: await hashPassword(crypto.randomBytes(32).toString('hex')),
        mustChangePassword: false,
        tokenVersion: { increment: 1 },
      },
    });
    const link = await PasswordTokenService.create(u.id, 'ACTIVATION');
    const ok = await EmailService.sendActivationEmail({
      to: u.email,
      fullName: u.fullName,
      departmentName: u.department.name,
      position: u.position,
      activationUrl: link.url,
    });
    await AuditService.log({ action: 'USER_ACTIVATION_REISSUED', entityType: 'User', entityId: u.id });
    if (ok) {
      sent++;
      console.log(`✉️  ${u.email}`);
    } else {
      console.log(`🔗 ${u.email}: ${link.url}`);
    }
  }
  console.log(`\nConcluído: ${users.length} contas protegidas, ${sent} emails enviados.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
