import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  KeyRound,
  Bell,
  CalendarPlus,
  Download,
  LogOut,
  ChevronDown,
  Copy,
  Check,
  RefreshCw,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import api, { apiErrorMessage } from '@/lib/api';
import { getPushState, enablePush, disablePush, PushState } from '@/lib/push';
import { PasswordFields, isPasswordFormValid } from '@/components/auth/PasswordFields';

type Feedback = { type: 'ok' | 'error'; text: string } | null;

const Section: React.FC<{
  id: string;
  icon: React.ReactNode;
  title: string;
  open: string | null;
  setOpen: (id: string | null) => void;
  children: React.ReactNode;
}> = ({ id, icon, title, open, setOpen, children }) => {
  const isOpen = open === id;
  return (
    <div className="rounded-2xl border border-slate-100 bg-slate-50">
      <button
        type="button"
        onClick={() => setOpen(isOpen ? null : id)}
        aria-expanded={isOpen}
        aria-controls={`section-${id}`}
        className="w-full flex items-center gap-3 p-3 text-left"
      >
        <span className="p-2 rounded-xl bg-white shadow-xs text-[#151e33]/70" aria-hidden="true">
          {icon}
        </span>
        <span className="flex-1 text-xs sm:text-sm font-bold text-[#151e33]">{title}</span>
        <ChevronDown className={`w-4 h-4 text-[#151e33]/50 transition-transform ${isOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {isOpen && (
        <div id={`section-${id}`} className="px-3 pb-3 text-[#151e33]">
          {children}
        </div>
      )}
    </div>
  );
};

const FeedbackLine: React.FC<{ feedback: Feedback }> = ({ feedback }) =>
  feedback ? (
    <p role="status" className={`mt-2 text-[11px] font-semibold ${feedback.type === 'ok' ? 'text-emerald-700' : 'text-rose-600'}`}>
      {feedback.text}
    </p>
  ) : null;

const primaryBtn =
  'inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#151e33] hover:bg-[#151e33]/90 text-white text-xs font-bold transition-all disabled:opacity-50';
const secondaryBtn =
  'inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-slate-200 hover:border-[#ff63f6] text-[#151e33] text-xs font-bold transition-all disabled:opacity-50';

const ChangePasswordForm: React.FC = () => {
  const { user, changePassword } = useAuth();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const valid = !!current && isPasswordFormValid(password, confirm, user?.email);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setFeedback(null);
    try {
      const message = await changePassword(current, password);
      setCurrent('');
      setPassword('');
      setConfirm('');
      setFeedback({ type: 'ok', text: message || 'Palavra-passe alterada. As outras sessões foram terminadas.' });
    } catch (err) {
      setFeedback({ type: 'error', text: apiErrorMessage(err, 'Não foi possível alterar a palavra-passe.') });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <input type="email" autoComplete="username" value={user?.email || ''} readOnly hidden />
      <div className="space-y-1.5">
        <label htmlFor="current-password" className="block text-xs font-bold uppercase tracking-wider">
          Palavra-passe atual
        </label>
        <input
          id="current-password"
          type="password"
          autoComplete="current-password"
          required
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          className="w-full h-11 px-4 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#ff63f6] focus:ring-2 focus:ring-[#ff63f6]/20"
        />
      </div>
      <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} email={user?.email} />
      <button type="submit" disabled={busy || !valid} className={primaryBtn}>
        {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
        Alterar palavra-passe
      </button>
      <FeedbackLine feedback={feedback} />
    </form>
  );
};

const PUSH_TEXT: Record<PushState, string> = {
  unsupported: 'Este navegador não suporta notificações.',
  'ios-install-required': 'No iPhone/iPad, primeiro instala a app: Partilhar → "Adicionar ao ecrã principal". Depois abre-a a partir do ícone.',
  'server-disabled': 'As notificações ainda não foram configuradas no servidor.',
  denied: 'Bloqueaste as notificações para esta app. Ativa-as nas definições do navegador/telemóvel.',
  enabled: 'Ativas neste dispositivo: recebes avisos de pedidos de saldo, reembolsos, SAD, eventos e suporte.',
  disabled: 'Recebe avisos quando um pedido teu é aprovado, há um novo evento ou te respondem no suporte.',
};

const NotificationsToggle: React.FC = () => {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  useEffect(() => {
    getPushState()
      .then(setState)
      .catch(() => setState('unsupported'));
  }, []);

  const toggle = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      if (state === 'enabled') {
        await disablePush();
        setState('disabled');
      } else {
        await enablePush();
        setState('enabled');
        setFeedback({ type: 'ok', text: 'Enviámos uma notificação de teste.' });
      }
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error && !('response' in err) ? err.message : apiErrorMessage(err) });
      getPushState().then(setState).catch(() => undefined);
    } finally {
      setBusy(false);
    }
  };

  if (!state) return <Loader2 className="w-4 h-4 animate-spin text-[#151e33]/50" aria-label="A carregar" />;

  return (
    <div>
      <p className="text-[11px] text-[#151e33]/70 leading-relaxed">{PUSH_TEXT[state]}</p>
      {(state === 'enabled' || state === 'disabled') && (
        <button type="button" onClick={toggle} disabled={busy} className={`mt-3 ${state === 'enabled' ? secondaryBtn : primaryBtn}`}>
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
          {state === 'enabled' ? 'Desativar neste dispositivo' : 'Ativar notificações'}
        </button>
      )}
      <FeedbackLine feedback={feedback} />
    </div>
  );
};

const CalendarFeed: React.FC = () => {
  const [url, setUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const load = async (regenerate = false) => {
    setBusy(true);
    setFeedback(null);
    try {
      const { data } = regenerate ? await api.post('/calendar/feed-url') : await api.get('/calendar/feed-url');
      setUrl(data.url);
      if (regenerate) setFeedback({ type: 'ok', text: 'Novo link gerado. O anterior deixou de funcionar.' });
    } catch (err) {
      setFeedback({ type: 'error', text: apiErrorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setFeedback({ type: 'error', text: 'Não foi possível copiar. Seleciona o link e copia manualmente.' });
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-[11px] text-[#151e33]/70 leading-relaxed">
        Subscreve os eventos da YME no Google Calendar, Apple Calendar ou Outlook (opção "Adicionar calendário a partir de URL").
        O link é pessoal: não o partilhes.
      </p>
      {url ? (
        <>
          <input
            readOnly
            value={url}
            onFocus={(e) => e.target.select()}
            aria-label="Link do calendário"
            className="w-full h-10 px-3 rounded-xl border border-slate-200 bg-white text-[11px] font-mono"
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={copy} className={primaryBtn}>
              {copied ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
              {copied ? 'Copiado' : 'Copiar link'}
            </button>
            <a href={url.replace(/^https?:/, 'webcal:')} className={secondaryBtn}>
              <CalendarPlus className="w-3.5 h-3.5" aria-hidden="true" /> Abrir no calendário
            </a>
            <button type="button" onClick={() => load(true)} disabled={busy} className={secondaryBtn}>
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Gerar novo link
            </button>
          </div>
        </>
      ) : (
        <button type="button" onClick={() => load(false)} disabled={busy} className={primaryBtn}>
          {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
          Obter link do calendário
        </button>
      )}
      <FeedbackLine feedback={feedback} />
    </div>
  );
};

const DataAndSessions: React.FC<{ onNavigate: () => void }> = ({ onNavigate }) => {
  const { logoutAllDevices } = useAuth();
  const [busy, setBusy] = useState<'export' | 'logout' | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const exportData = async () => {
    setBusy('export');
    setFeedback(null);
    try {
      const { data } = await api.get('/users/me/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = 'os-meus-dados-yme.json';
      a.click();
      URL.revokeObjectURL(href);
    } catch (err) {
      setFeedback({ type: 'error', text: apiErrorMessage(err) });
    } finally {
      setBusy(null);
    }
  };

  const logoutEverywhere = async () => {
    if (!window.confirm('Terminar a sessão em todos os dispositivos (incluindo este)?')) return;
    setBusy('logout');
    try {
      await logoutAllDevices();
    } catch (err) {
      setFeedback({ type: 'error', text: apiErrorMessage(err) });
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-[11px] text-[#151e33]/70 leading-relaxed">
        Descarrega uma cópia dos teus dados pessoais guardados na app (RGPD). Consulta também a{' '}
        <Link to="/privacidade" onClick={onNavigate} className="font-bold underline hover:text-[#ff63f6]">
          política de privacidade
        </Link>
        .
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={exportData} disabled={busy !== null} className={secondaryBtn}>
          {busy === 'export' ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Download className="w-3.5 h-3.5" aria-hidden="true" />}
          Descarregar os meus dados
        </button>
        <button
          type="button"
          onClick={logoutEverywhere}
          disabled={busy !== null}
          className={`${secondaryBtn} hover:border-rose-400 hover:text-rose-600`}
        >
          {busy === 'logout' ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <LogOut className="w-3.5 h-3.5" aria-hidden="true" />}
          Terminar sessão em todos os dispositivos
        </button>
      </div>
      <FeedbackLine feedback={feedback} />
    </div>
  );
};

/** Definições pessoais: palavra-passe, notificações, calendário, dados e sessões. */
export const ProfileSettings: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="mt-5 space-y-2">
      <h3 className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#151e33]/50">
        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" /> Definições
      </h3>
      <Section id="password" icon={<KeyRound className="w-4 h-4" />} title="Alterar palavra-passe" open={open} setOpen={setOpen}>
        <ChangePasswordForm />
      </Section>
      <Section id="push" icon={<Bell className="w-4 h-4" />} title="Notificações" open={open} setOpen={setOpen}>
        <NotificationsToggle />
      </Section>
      <Section id="calendar" icon={<CalendarPlus className="w-4 h-4" />} title="Calendário no telemóvel" open={open} setOpen={setOpen}>
        <CalendarFeed />
      </Section>
      <Section id="data" icon={<Download className="w-4 h-4" />} title="Os meus dados e sessões" open={open} setOpen={setOpen}>
        <DataAndSessions onNavigate={onClose} />
      </Section>
    </div>
  );
};
