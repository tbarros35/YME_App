import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import api, { apiErrorMessage } from '@/lib/api';
import { AuthShell, FormAlert } from '@/components/auth/AuthShell';

export const ForgotPassword: React.FC = () => {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.post('/auth/forgot-password', { email });
      setDone(data.message);
    } catch (err) {
      setError(apiErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Recuperar palavra-passe" subtitle="Indica o email com que entras na app. Vais receber um link para definir uma nova palavra-passe.">
      {done ? (
        <div className="space-y-4">
          <FormAlert kind="success">{done}</FormAlert>
          <p className="text-xs text-[#151e33]/60">O link expira em 1 hora. Verifica também a pasta de spam.</p>
          <Link to="/login" className="block text-center text-sm font-bold underline">
            Voltar ao início de sessão
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          {error && <FormAlert kind="error">{error}</FormAlert>}
          <div className="space-y-1.5">
            <label htmlFor="email" className="block text-xs font-bold uppercase tracking-wider">
              Email
            </label>
            <div className="relative flex items-center">
              <Mail className="absolute left-3.5 h-4 w-4 text-[#151e33]/60" aria-hidden="true" />
              <input
                id="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 bg-white text-sm focus:outline-none focus:border-[#ff63f6] focus:ring-2 focus:ring-[#ff63f6]/20"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full h-11 bg-[#151e33] hover:bg-[#1e2a47] text-white text-sm font-bold rounded-xl disabled:opacity-50"
          >
            {loading ? 'A enviar...' : 'Enviar link'}
          </button>
          <Link to="/login" className="block text-center text-xs font-semibold text-[#151e33]/70 hover:text-[#151e33]">
            Voltar ao início de sessão
          </Link>
        </form>
      )}
    </AuthShell>
  );
};

export default ForgotPassword;
