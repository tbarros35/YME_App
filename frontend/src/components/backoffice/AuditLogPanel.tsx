import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { History, ChevronDown, Loader2 } from 'lucide-react';
import api from '@/lib/api';

interface AuditItem {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  details: unknown;
  createdAt: string;
  actor: { id: string; fullName: string } | null;
}

const ACTION_LABELS: Record<string, string> = {
  USER_CREATED: 'Membro criado',
  USER_UPDATED: 'Membro atualizado',
  USER_DELETED: 'Membro eliminado',
  USER_ACTIVATION_RESENT: 'Link de ativação reenviado',
  USER_PASSWORD_RESET_BY_ADMIN: 'Link de redefinição enviado',
  WALLET_TRANSACTION_CREATED: 'Movimento na carteira',
  WALLET_REQUEST_APPROVED: 'Pedido de saldo aprovado',
  WALLET_REQUEST_REJECTED: 'Pedido de saldo rejeitado',
  REIMBURSEMENT_APPROVED: 'Reembolso aprovado',
  REIMBURSEMENT_REJECTED: 'Reembolso rejeitado',
  SAD_EVALUATION_CREATED: 'Avaliação SAD publicada',
  CALENDAR_EVENT_CREATED: 'Evento criado',
  AUTH_ACCOUNT_LOCKED: 'Conta bloqueada (tentativas falhadas)',
  AUTH_PASSWORD_CHANGED: 'Palavra-passe alterada',
  AUTH_PASSWORD_RESET_REQUESTED: 'Pedido de recuperação de palavra-passe',
  AUTH_PASSWORD_SET_FIRST_LOGIN: 'Palavra-passe definida (1.º acesso)',
  CALENDAR_EVENT_DELETED: 'Evento eliminado',
};

const ENTITY_FILTERS = [
  { value: '', label: 'Tudo' },
  { value: 'User', label: 'Membros' },
  { value: 'WalletTransaction', label: 'Movimentos' },
  { value: 'WalletRequest', label: 'Pedidos' },
  { value: 'ReimbursementRequest', label: 'Reembolsos' },
  { value: 'EvaluationSAD', label: 'SAD' },
  { value: 'CalendarEvent', label: 'Eventos' },
];

/** Registo de ações sensíveis (só Admin). Permite responder a "quem aprovou isto?". */
export const AuditLogPanel: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState('');

  const { data, isLoading } = useQuery<{ items: AuditItem[]; pagination: { totalPages: number } }>({
    queryKey: ['audit-log', page, entityType],
    queryFn: async () => (await api.get('/users/audit-log', { params: { page, limit: 25, entityType: entityType || undefined } })).data,
    enabled: open,
  });

  return (
    <div className="mt-6 rounded-2xl border border-[#151e33]/10 bg-white">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="w-full flex items-center gap-2 px-4 py-3 text-left text-sm font-bold text-[#151e33]"
      >
        <History className="h-4 w-4 text-[#ff63f6]" aria-hidden="true" />
        <span className="flex-1">Registo de auditoria</span>
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="px-4 pb-4">
          <div className="flex flex-wrap gap-1.5 mb-3">
            {ENTITY_FILTERS.map((f) => (
              <button
                key={f.value}
                type="button"
                onClick={() => {
                  setEntityType(f.value);
                  setPage(1);
                }}
                className={`px-3 py-1 rounded-full text-[11px] font-bold border ${
                  entityType === f.value ? 'bg-[#151e33] text-white border-[#151e33]' : 'border-[#151e33]/15 text-[#151e33]'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin text-[#151e33]/50" aria-label="A carregar" />
          ) : !data?.items.length ? (
            <p className="text-xs text-[#151e33]/50 italic">Sem registos.</p>
          ) : (
            <ul className="divide-y divide-[#151e33]/5 text-xs">
              {data.items.map((item) => (
                <li key={item.id} className="py-2 flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-3">
                  <time className="text-[11px] text-[#151e33]/50 font-mono shrink-0" dateTime={item.createdAt}>
                    {new Date(item.createdAt).toLocaleString('pt-PT')}
                  </time>
                  <span className="font-bold text-[#151e33]">{ACTION_LABELS[item.action] || item.action}</span>
                  <span className="text-[#151e33]/60">por {item.actor?.fullName || 'sistema'}</span>
                  {item.details != null && (
                    <span className="text-[11px] text-[#151e33]/50 truncate" title={JSON.stringify(item.details)}>
                      {JSON.stringify(item.details)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {data && data.pagination.totalPages > 1 && (
            <div className="flex items-center justify-end gap-2 mt-3 text-xs">
              <button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)} className="px-3 py-1 rounded-full border disabled:opacity-40">
                Anterior
              </button>
              <span>
                {page} / {data.pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= data.pagination.totalPages}
                onClick={() => setPage(page + 1)}
                className="px-3 py-1 rounded-full border disabled:opacity-40"
              >
                Seguinte
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
