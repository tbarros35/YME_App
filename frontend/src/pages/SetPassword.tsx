import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import api, { apiErrorMessage } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { AuthShell, FormAlert } from '@/components/auth/AuthShell';
import { PasswordFields, isPasswordFormValid } from '@/components/auth/PasswordFields';

interface TokenInfo {
  purpose: 'ACTIVATION' | 'RESET';
  fullName: string;
  email: string;
}

/** Ativação de conta (link de boas-vindas) e redefinição de palavra-passe (link de recuperação). */
export const SetPassword: React.FC = () => {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { applySession } = useAuth();
  const [token] = useState(() => params.get('token') || '');
  const [info, setInfo] = useState<TokenInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Remove o token da barra de endereço (não fica no histórico nem é partilhado por engano)
    if (params.get('token')) window.history.replaceState(null, '', '/definir-password');
    if (!token) {
      setLoadError('Link incompleto. Abre o link diretamente a partir do email.');
      return;
    }
    api
      .post('/auth/password-token/describe', { token })
      .then(({ data }) => setInfo(data))
      .catch((err) => setLoadError(apiErrorMessage(err, 'Este link é inválido ou expirou.')));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isPasswordFormValid(password, confirm, info?.email)) return;
    setSaving(true);
    setError(null);
    try {
      const { data } = await api.post('/auth/password-token/complete', { token, password });
      applySession(data);
      navigate('/', { replace: true });
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  if (loadError) {
    return (
      <AuthShell title="Link inválido">
        <div className="space-y-4">
          <FormAlert kind="error">{loadError}</FormAlert>
          <Link to="/recuperar-password" className="block text-center text-sm font-bold underline">
            Pedir um novo link
          </Link>
        </div>
      </AuthShell>
    );
  }

  if (!info) {
    return (
      <AuthShell title="A verificar o link...">
        <div className="h-10 w-10 mx-auto animate-spin rounded-full border-4 border-[#ff63f6] border-t-transparent" />
      </AuthShell>
    );
  }

  const isActivation = info.purpose === 'ACTIVATION';
  return (
    <AuthShell
      title={isActivation ? 'Ativar a tua conta' : 'Nova palavra-passe'}
      subtitle={
        <>
          Olá, <strong className="text-[#151e33]">{info.fullName}</strong>!{' '}
          {isActivation ? 'Escolhe a palavra-passe com que vais entrar na YME APP.' : 'Escolhe uma nova palavra-passe.'}
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        {error && <FormAlert kind="error">{error}</FormAlert>}
        <input type="email" autoComplete="username" value={info.email} readOnly hidden />
        <PasswordFields password={password} confirm={confirm} onPassword={setPassword} onConfirm={setConfirm} email={info.email} />
        <button
          type="submit"
          disabled={saving || !isPasswordFormValid(password, confirm, info.email)}
          className="w-full h-11 bg-[#151e33] hover:bg-[#1e2a47] text-white text-sm font-bold rounded-xl disabled:opacity-50"
        >
          {saving ? 'A guardar...' : isActivation ? 'Ativar conta e entrar' : 'Guardar e entrar'}
        </button>
      </form>
    </AuthShell>
  );
};

export default SetPassword;
