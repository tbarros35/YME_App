import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

type TxClient = Prisma.TransactionClient | typeof prisma;

export interface AuditEntry {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: Record<string, unknown>;
  ip?: string | null;
}

export class AuditService {
  /** Regista uma ação sensível. Pode ser usado dentro de uma transação (passar `tx`). */
  static async log(entry: AuditEntry, tx: TxClient = prisma) {
    try {
      await tx.auditLog.create({
        data: {
          actorId: entry.actorId ?? null,
          action: entry.action,
          entityType: entry.entityType,
          entityId: entry.entityId ?? null,
          details: (entry.details as Prisma.InputJsonValue) ?? undefined,
          ip: entry.ip ?? null,
        },
      });
    } catch (err) {
      // Dentro de uma transação, o erro tem de propagar para fazer rollback
      if (tx !== prisma) throw err;
      console.error('[AuditService] Falha ao registar auditoria:', err);
    }
  }

  static async list(params: { page?: number; limit?: number; entityType?: string; actorId?: string }) {
    const page = Math.max(1, params.page || 1);
    const limit = Math.min(100, Math.max(1, params.limit || 50));
    const where: Prisma.AuditLogWhereInput = {
      ...(params.entityType ? { entityType: params.entityType } : {}),
      ...(params.actorId ? { actorId: params.actorId } : {}),
    };
    const [total, items] = await Promise.all([
      prisma.auditLog.count({ where }),
      prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: { actor: { select: { id: true, fullName: true, email: true } } },
      }),
    ]);
    return { items, pagination: { page, limit, totalItems: total, totalPages: Math.ceil(total / limit) } };
  }
}
