import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, Mail } from 'lucide-react';
import api from '@/lib/api';

interface ContactGroup {
  key: string;
  title: string;
  description: string;
  members: { id: string; fullName: string; email: string; position: string; avatarUrl: string | null }[];
}

/** "Quem contactar": ExBo, Heads/Managers de RH e de Legal & Finance. */
export const ContactsList: React.FC = () => {
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery<{ groups: ContactGroup[] }>({
    queryKey: ['contacts'],
    queryFn: async () => (await api.get('/users/contacts')).data,
    enabled: open,
    staleTime: 10 * 60 * 1000,
  });

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#151e33] hover:text-[#ff63f6]"
      >
        Quem contactar
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="mt-3 space-y-3">
          {isLoading && <p className="text-[11px] text-[#151e33]/50">A carregar…</p>}
          {data?.groups
            .filter((g) => g.members.length > 0)
            .map((g) => (
              <div key={g.key}>
                <p className="text-[11px] font-extrabold text-[#151e33] uppercase tracking-wider">{g.title}</p>
                <p className="text-[10px] text-[#151e33]/60 mb-1">{g.description}</p>
                <ul className="space-y-1">
                  {g.members.map((m) => (
                    <li key={m.id} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="truncate">
                        <span className="font-semibold text-[#151e33]">{m.fullName}</span>
                        <span className="text-[#151e33]/50"> · {m.position}</span>
                      </span>
                      <a
                        href={`mailto:${m.email}`}
                        className="shrink-0 p-1.5 rounded-full hover:bg-[#ff63f6]/10 text-[#151e33]/60 hover:text-[#ff63f6]"
                        aria-label={`Enviar email a ${m.fullName}`}
                        title={m.email}
                      >
                        <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
        </div>
      )}
    </div>
  );
};
