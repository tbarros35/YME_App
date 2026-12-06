import React, { useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { ShieldCheck, AlertCircle, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { apiErrorMessage } from '@/lib/api';
import { PasswordFields, isPasswordFormValid } from './PasswordFields';

/**
 * Contas antigas (criadas com palavra-passe temporária) têm de definir uma
 * palavra-passe própria antes de usar a app. O servidor também o impõe.
 */
export const FirstLoginModal: React.FC = () => {
  const { user, changeFirstPassword, logout } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  if (!user || !user.mustChangePassword) return null;

  const valid = isPasswordFormValid(newPassword, confirmPassword, user.email);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid) return;
    setError(null);
    try {
      setIsLoading(true);
      await changeFirstPassword(newPassword);
    } catch (err) {
      setError(apiErrorMessage(err, 'Ocorreu um erro ao definir a palavra-passe. Tenta novamente.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#151e33]/70 backdrop-blur-md"
      role="dialog"
      aria-modal="true"
      aria-labelledby="first-login-title"
    >
      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-100 overflow-hidden max-h-[95vh] overflow-y-auto">
        <div className="h-2 w-full bg-gradient-to-r from-[#151e33] via-[#ff63f6] to-[#151e33]" />

        <div className="p-6 sm:p-8">
          <div className="flex items-center justify-center w-14 h-14 mx-auto mb-4 rounded-2xl bg-[#ff63f6]/10 text-[#ff63f6]">
            <ShieldCheck className="w-8 h-8" aria-hidden="true" />
          </div>

          <h2 id="first-login-title" className="text-xl sm:text-2xl font-black text-center text-[#151e33] tracking-tight">
            Define a tua palavra-passe
          </h2>

          <p className="mt-2 text-xs sm:text-sm text-center text-[#151e33]/70 leading-relaxed">
            Olá, <strong className="text-[#151e33]">{user.fullName}</strong>! Antes de continuar, escolhe uma palavra-passe só tua.
            Podes alterá-la mais tarde no teu perfil.
          </p>

          {error && (
            <div role="alert" className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4 text-[#151e33]">
            <input type="email" autoComplete="username" value={user.email} readOnly hidden />
            <PasswordFields
              password={newPassword}
              confirm={confirmPassword}
              onPassword={setNewPassword}
              onConfirm={setConfirmPassword}
              email={user.email}
            />
            <Button
              type="submit"
              disabled={isLoading || !valid}
              className="w-full mt-2 py-3 bg-[#151e33] hover:bg-[#151e33]/90 text-white font-bold rounded-xl transition-all shadow-md"
            >
              {isLoading ? 'A guardar...' : 'Guardar e entrar'}
            </Button>
          </form>

          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#151e33]/60 hover:text-red-600 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Terminar sessão</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
