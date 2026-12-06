import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { passwordProblem, passwordScore, PASSWORD_MIN_LENGTH } from '@/lib/password';

const inputClass =
  'w-full h-11 px-4 pr-10 rounded-xl border border-slate-200 bg-white text-sm text-[#151e33] placeholder:text-slate-400 focus:outline-none focus:border-[#ff63f6] focus:ring-2 focus:ring-[#ff63f6]/20 transition-all font-medium';

const SCORE_LABELS = ['Muito fraca', 'Fraca', 'Razoável', 'Boa', 'Forte'];
const SCORE_COLORS = ['bg-rose-400', 'bg-rose-400', 'bg-amber-400', 'bg-emerald-400', 'bg-emerald-500'];

interface Props {
  password: string;
  confirm: string;
  onPassword: (v: string) => void;
  onConfirm: (v: string) => void;
  email?: string;
  label?: string;
}

/** Nova palavra-passe + confirmação, com indicador de força. Usado em ativação, reset e alteração. */
export const PasswordFields: React.FC<Props> = ({ password, confirm, onPassword, onConfirm, email, label = 'Nova palavra-passe' }) => {
  const [show, setShow] = useState(false);
  const score = passwordScore(password);
  const problem = password ? passwordProblem(password, email) : null;

  return (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <label htmlFor="new-password" className="block text-xs font-bold uppercase tracking-wider">
          {label}
        </label>
        <div className="relative flex items-center">
          <input
            id="new-password"
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            required
            minLength={PASSWORD_MIN_LENGTH}
            value={password}
            onChange={(e) => onPassword(e.target.value)}
            className={inputClass}
            aria-describedby="password-help"
          />
          <button
            type="button"
            onClick={() => setShow(!show)}
            className="absolute right-3.5 text-slate-400 hover:text-[#151e33]"
            aria-label={show ? 'Ocultar palavra-passe' : 'Mostrar palavra-passe'}
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
        <div className="flex gap-1 pt-1" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`h-1 flex-1 rounded-full ${i < score ? SCORE_COLORS[score] : 'bg-slate-200'}`} />
          ))}
        </div>
        <p id="password-help" className={`text-[11px] ${problem ? 'text-rose-600' : 'text-slate-500'}`}>
          {password ? problem || `Força: ${SCORE_LABELS[score]}` : `Mínimo ${PASSWORD_MIN_LENGTH} caracteres, com letras e números ou símbolos.`}
        </p>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="confirm-password" className="block text-xs font-bold uppercase tracking-wider">
          Confirmar palavra-passe
        </label>
        <input
          id="confirm-password"
          type={show ? 'text' : 'password'}
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => onConfirm(e.target.value)}
          className={inputClass}
        />
        {confirm && confirm !== password && <p className="text-[11px] text-rose-600">As palavras-passe não coincidem.</p>}
      </div>
    </div>
  );
};

export const isPasswordFormValid = (password: string, confirm: string, email?: string) =>
  !!password && password === confirm && !passwordProblem(password, email);
