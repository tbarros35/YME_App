import React, { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { WifiOff, RefreshCw } from 'lucide-react';

/** Aviso de "sem ligação" e de "nova versão disponível". */
export const PwaStatus: React.FC = () => {
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, registration) {
      // Verifica se há nova versão a cada hora (a app pode ficar aberta dias no telemóvel)
      if (registration) setInterval(() => registration.update().catch(() => undefined), 60 * 60 * 1000);
    },
  });

  return (
    <div className="fixed left-1/2 -translate-x-1/2 bottom-24 lg:bottom-6 z-[60] flex flex-col gap-2 w-[calc(100%-2rem)] max-w-sm" aria-live="polite">
      {!online && (
        <div className="flex items-center gap-2 rounded-2xl bg-[#151e33] text-white px-4 py-3 text-xs font-semibold shadow-lg">
          <WifiOff className="h-4 w-4 text-[#ff63f6] shrink-0" aria-hidden="true" />
          Sem ligação à internet. Os dados podem estar desatualizados.
        </div>
      )}
      {needRefresh && (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-white border border-[#ff63f6]/40 px-4 py-3 text-xs font-semibold text-[#151e33] shadow-lg">
          <span>Há uma nova versão da app.</span>
          <button
            type="button"
            onClick={() => updateServiceWorker(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#151e33] text-white px-3 py-1.5 font-bold"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Atualizar
          </button>
        </div>
      )}
    </div>
  );
};
