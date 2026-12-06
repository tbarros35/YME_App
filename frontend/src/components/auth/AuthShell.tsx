import React from 'react';
import { Link } from 'react-router-dom';
import { YmeLogo } from '@/components/ui/YmeLogo';

/** Moldura comum aos ecrãs públicos (login, recuperar e definir palavra-passe). */
export const AuthShell: React.FC<{ title: string; subtitle?: React.ReactNode; children: React.ReactNode }> = ({
  title,
  subtitle,
  children,
}) => (
  <main className="min-h-screen w-full flex items-center justify-center p-4 bg-[#fafbfc] text-[#151e33]">
    <div className="w-full max-w-md animate-fade-in">
      <Link to="/login" className="flex flex-col items-center justify-center mb-6 sm:mb-8 select-none" aria-label="YME APP">
        <YmeLogo className="h-24 sm:h-28 w-auto" />
        <span className="text-xl sm:text-2xl font-bold tracking-tight -mt-2 sm:-mt-3">App</span>
      </Link>
      <section className="bg-white rounded-[36px] p-8 sm:p-10 shadow-[0px_4px_24px_rgba(21,30,51,0.06)] border border-[#151e33]/10">
        <div className="flex items-center gap-2.5 mb-1.5">
          <span className="w-[3px] h-[20px] bg-[#ff63f6] rounded-full inline-block shrink-0" aria-hidden="true" />
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">{title}</h1>
        </div>
        {subtitle && <p className="text-xs sm:text-sm text-[#151e33]/60 mb-6 font-medium">{subtitle}</p>}
        {children}
      </section>
      <p className="text-center text-[11px] text-[#151e33]/50 mt-6">
        <Link to="/privacidade" className="underline hover:text-[#151e33]">
          Política de privacidade
        </Link>
      </p>
    </div>
  </main>
);

export const FormAlert: React.FC<{ kind: 'error' | 'success'; children: React.ReactNode }> = ({ kind, children }) => (
  <div
    role={kind === 'error' ? 'alert' : 'status'}
    className={
      kind === 'error'
        ? 'p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold'
        : 'p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold'
    }
  >
    {children}
  </div>
);
