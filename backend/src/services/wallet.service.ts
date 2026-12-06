import { prisma } from '../config/prisma';
import { Prisma, WalletType, WalletRequestStatus, ReimbursementStatus } from '@prisma/client';
import { httpError } from '../lib/errors';
import { AuditService } from './audit.service';
import { NotificationService } from './notification.service';

type Tx = Prisma.TransactionClient | typeof prisma;

const round2 = (n: number) => Math.round(n * 100) / 100;
const eur = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;

/** Saldo disponível = saldo contabilístico − pedidos de utilização ainda pendentes. */
export const computeAvailable = (balance: number, pending: number) => round2(balance - pending);

const userSummarySelect = {
  id: true,
  fullName: true,
  email: true,
  position: true,
  department: { select: { name: true } },
} satisfies Prisma.UserSelect;

const reviewerSelect = { id: true, fullName: true } satisfies Prisma.UserSelect;

const conflictOfInterest = () =>
  httpError(403, 'CONFLICT_OF_INTEREST', 'Não podes rever nem movimentar a tua própria carteira. Pede a outro responsável.');

const alreadyProcessed = (status: string, noun = 'pedido') =>
  httpError(400, 'REQUEST_ALREADY_PROCESSED', `Este ${noun} já foi ${status === 'APPROVED' ? 'aprovado' : 'recusado'} anteriormente.`);

const mapRequest = <T extends { amount: Prisma.Decimal }>(r: T) => ({ ...r, amount: Number(r.amount) });

export class WalletService {
  static async getUserBalance(userId: string, tx: Tx = prisma): Promise<number> {
    const agg = await tx.walletTransaction.aggregate({ where: { userId }, _sum: { amount: true } });
    return round2(Number(agg._sum.amount ?? 0));
  }

  static async getPendingAmount(userId: string, tx: Tx = prisma): Promise<number> {
    const agg = await tx.walletRequest.aggregate({ where: { userId, status: 'PENDING' }, _sum: { amount: true } });
    return round2(Number(agg._sum.amount ?? 0));
  }

  static async getWalletDetails(userId: string, page = 1, limit = 20, typeFilter?: WalletType) {
    const pageNumber = Math.max(1, page || 1);
    const pageSize = Math.max(1, Math.min(100, limit || 20));
    const where: Prisma.WalletTransactionWhereInput = {
      userId,
      ...(typeFilter && Object.values(WalletType).includes(typeFilter) ? { type: typeFilter } : {}),
    };

    const [earnings, spendings, pendingAmount, totalTransactions, transactions] = await Promise.all([
      prisma.walletTransaction.aggregate({ where: { userId, amount: { gt: 0 } }, _sum: { amount: true } }),
      prisma.walletTransaction.aggregate({ where: { userId, amount: { lt: 0 } }, _sum: { amount: true } }),
      this.getPendingAmount(userId),
      prisma.walletTransaction.count({ where }),
      prisma.walletTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (pageNumber - 1) * pageSize,
        take: pageSize,
      }),
    ]);

    const totalEarnings = round2(Number(earnings._sum.amount ?? 0));
    const totalSpendings = round2(Math.abs(Number(spendings._sum.amount ?? 0)));
    const balance = round2(totalEarnings - totalSpendings);

    const result = {
      balance,
      pendingAmount,
      availableBalance: computeAvailable(balance, pendingAmount),
      totalEarnings,
      totalSpendings,
      pagination: {
        page: pageNumber,
        limit: pageSize,
        totalItems: totalTransactions,
        totalPages: Math.ceil(totalTransactions / pageSize),
      },
      transactions: transactions.map((t) => ({
        id: t.id,
        userId: t.userId,
        amount: Number(t.amount),
        type: t.type,
        description: t.description,
        createdAt: t.createdAt,
      })),
    };
    return { ...result, data: result };
  }

  static async createTransaction(
    data: { userId: string; amount: number; type: WalletType; description: string },
    actorId: string
  ) {
    if (data.userId === actorId) throw conflictOfInterest();

    const user = await prisma.user.findUnique({ where: { id: data.userId } });
    if (!user) throw httpError(404, 'USER_NOT_FOUND', 'Membro não encontrado.');

    let amount = round2(data.amount);
    if (data.type === WalletType.EVENT_SPEND && amount > 0) amount = -amount;

    const transaction = await prisma.$transaction(async (tx) => {
      if (amount < 0) {
        const balance = await this.getUserBalance(data.userId, tx);
        if (balance + amount < 0) {
          throw httpError(400, 'INSUFFICIENT_FUNDS', `Saldo insuficiente: o membro tem ${eur(balance)}.`);
        }
      }
      const created = await tx.walletTransaction.create({
        data: { userId: data.userId, amount: new Prisma.Decimal(amount), type: data.type, description: data.description.trim() },
      });
      await AuditService.log(
        {
          actorId,
          action: 'WALLET_TRANSACTION_CREATED',
          entityType: 'WalletTransaction',
          entityId: created.id,
          details: { userId: data.userId, amount, type: data.type, description: data.description },
        },
        tx
      );
      return created;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    NotificationService.notify([data.userId], {
      title: amount > 0 ? `💰 +${eur(amount)} na tua carteira YME` : `Movimento de ${eur(amount)} na tua carteira`,
      body: data.description,
      url: '/wallet',
    });

    return {
      id: transaction.id,
      userId: transaction.userId,
      amount: Number(transaction.amount),
      type: transaction.type,
      description: transaction.description,
      createdAt: transaction.createdAt,
    };
  }

  static async createWalletRequest(data: { userId: string; amount: number; justification: string }) {
    const amount = round2(data.amount);
    if (!amount || amount <= 0) throw httpError(400, 'INVALID_AMOUNT', 'O montante solicitado deve ser superior a 0,00 €.');
    if (!data.justification || data.justification.trim().length < 5) {
      throw httpError(
        400,
        'JUSTIFICATION_REQUIRED',
        'Indica uma justificação com pelo menos 5 caracteres sobre o efeito para o qual pretendes utilizar o dinheiro.'
      );
    }

    const request = await prisma.$transaction(async (tx) => {
      const [balance, pending] = await Promise.all([
        this.getUserBalance(data.userId, tx),
        this.getPendingAmount(data.userId, tx),
      ]);
      const available = computeAvailable(balance, pending);
      if (amount > available) {
        throw httpError(
          400,
          'INSUFFICIENT_FUNDS',
          pending > 0
            ? `Saldo disponível insuficiente: tens ${eur(balance)}, dos quais ${eur(pending)} já estão reservados em pedidos pendentes (disponível: ${eur(available)}).`
            : `Saldo insuficiente. O montante solicitado (${eur(amount)}) é superior ao teu saldo (${eur(balance)}).`
        );
      }
      return tx.walletRequest.create({
        data: { userId: data.userId, amount: new Prisma.Decimal(amount), justification: data.justification.trim(), status: 'PENDING' },
        include: { user: { select: userSummarySelect } },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    NotificationService.walletReviewerIds()
      .then((ids) =>
        NotificationService.notify(
          ids.filter((id) => id !== data.userId),
          {
            title: '🧾 Novo pedido de utilização de saldo',
            body: `${request.user.fullName} pediu ${eur(amount)}: ${request.justification.slice(0, 80)}`,
            url: '/backoffice',
            tag: 'wallet-requests',
          }
        )
      )
      .catch(() => undefined);

    return {
      id: request.id,
      userId: request.userId,
      amount: Number(request.amount),
      justification: request.justification,
      status: request.status,
      createdAt: request.createdAt,
      user: request.user,
    };
  }

  static async getMyRequests(userId: string) {
    const requests = await prisma.walletRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { reviewedBy: { select: reviewerSelect } },
    });
    return requests.map(mapRequest);
  }

  static async getAllRequests(statusFilter?: WalletRequestStatus) {
    const requests = await prisma.walletRequest.findMany({
      where: statusFilter && Object.values(WalletRequestStatus).includes(statusFilter) ? { status: statusFilter } : {},
      orderBy: { createdAt: 'desc' },
      include: { user: { select: userSummarySelect }, reviewedBy: { select: reviewerSelect } },
    });

    const userIds = [...new Set(requests.map((r) => r.userId))];
    const [balances, pendings] = await Promise.all([
      prisma.walletTransaction.groupBy({ by: ['userId'], where: { userId: { in: userIds } }, _sum: { amount: true } }),
      prisma.walletRequest.groupBy({
        by: ['userId'],
        where: { userId: { in: userIds }, status: 'PENDING' },
        _sum: { amount: true },
      }),
    ]);
    const balanceMap = new Map(balances.map((b) => [b.userId, round2(Number(b._sum.amount ?? 0))]));
    const pendingMap = new Map(pendings.map((p) => [p.userId, round2(Number(p._sum.amount ?? 0))]));

    return requests.map((r) => ({
      ...mapRequest(r),
      currentMemberBalance: balanceMap.get(r.userId) ?? 0,
      memberPendingAmount: pendingMap.get(r.userId) ?? 0,
    }));
  }

  static async getPendingRequestsCount(): Promise<number> {
    return prisma.walletRequest.count({ where: { status: 'PENDING' } });
  }

  static async approveRequest(requestId: string, reviewerId: string) {
    const result = await prisma.$transaction(async (tx) => {
      const request = await tx.walletRequest.findUnique({ where: { id: requestId } });
      if (!request) throw httpError(404, 'NOT_FOUND', 'Pedido de utilização não encontrado.');
      if (request.userId === reviewerId) throw conflictOfInterest();
      if (request.status !== 'PENDING') throw alreadyProcessed(request.status);

      const reqAmount = Number(request.amount);
      const balance = await this.getUserBalance(request.userId, tx);
      if (reqAmount > balance) {
        throw httpError(
          400,
          'INSUFFICIENT_FUNDS',
          `Saldo insuficiente: o membro dispõe de ${eur(balance)}, mas o montante requerido é de ${eur(reqAmount)}.`
        );
      }

      const updatedRequest = await tx.walletRequest.update({
        where: { id: requestId },
        data: { status: 'APPROVED', reviewedById: reviewerId, reviewedAt: new Date() },
        include: { user: { select: { id: true, fullName: true, email: true } }, reviewedBy: { select: reviewerSelect } },
      });
      const transaction = await tx.walletTransaction.create({
        data: {
          userId: request.userId,
          amount: new Prisma.Decimal(-reqAmount),
          type: WalletType.EVENT_SPEND,
          description: `Utilização de saldo aprovada: ${request.justification}`,
        },
      });
      await AuditService.log(
        {
          actorId: reviewerId,
          action: 'WALLET_REQUEST_APPROVED',
          entityType: 'WalletRequest',
          entityId: requestId,
          details: { userId: request.userId, amount: reqAmount, transactionId: transaction.id },
        },
        tx
      );
      return { updatedRequest, transaction };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    const { updatedRequest, transaction } = result;
    NotificationService.notify([updatedRequest.userId], {
      title: '✅ Pedido de saldo aprovado',
      body: `${eur(Number(updatedRequest.amount))} — ${updatedRequest.justification.slice(0, 80)}`,
      url: '/wallet',
    });

    return {
      request: {
        id: updatedRequest.id,
        userId: updatedRequest.userId,
        amount: Number(updatedRequest.amount),
        justification: updatedRequest.justification,
        status: updatedRequest.status,
        reviewedBy: updatedRequest.reviewedBy,
        reviewedAt: updatedRequest.reviewedAt,
        updatedAt: updatedRequest.updatedAt,
      },
      transaction: {
        id: transaction.id,
        amount: Number(transaction.amount),
        type: transaction.type,
        description: transaction.description,
        createdAt: transaction.createdAt,
      },
    };
  }

  static async rejectRequest(requestId: string, reviewerId: string, reason?: string) {
    const request = await prisma.walletRequest.findUnique({ where: { id: requestId } });
    if (!request) throw httpError(404, 'NOT_FOUND', 'Pedido de utilização não encontrado.');
    if (request.userId === reviewerId) throw conflictOfInterest();
    if (request.status !== 'PENDING') throw alreadyProcessed(request.status);

    const updated = await prisma.$transaction(async (tx) => {
      const claimed = await tx.walletRequest.updateMany({
        where: { id: requestId, status: 'PENDING' },
        data: {
          status: 'REJECTED',
          rejectionReason: reason?.trim() || 'Pedido de utilização recusado pela Direção / Legal.',
          reviewedById: reviewerId,
          reviewedAt: new Date(),
        },
      });
      if (claimed.count === 0) throw alreadyProcessed('REJECTED');
      await AuditService.log(
        { actorId: reviewerId, action: 'WALLET_REQUEST_REJECTED', entityType: 'WalletRequest', entityId: requestId, details: { reason } },
        tx
      );
      return tx.walletRequest.findUniqueOrThrow({ where: { id: requestId }, include: { reviewedBy: { select: reviewerSelect } } });
    });

    NotificationService.notify([updated.userId], {
      title: '❌ Pedido de saldo recusado',
      body: updated.rejectionReason || 'Consulta os detalhes na app.',
      url: '/wallet',
    });

    return mapRequest(updated);
  }

  // ================= Reembolsos (compras feitas para a YME) =================

  static async createReimbursementRequest(data: { userId: string; amount: number; justification: string; receiptUrl: string }) {
    const amount = round2(data.amount);
    if (!amount || amount <= 0) throw httpError(400, 'INVALID_AMOUNT', 'O montante do reembolso deve ser superior a 0,00 €.');
    if (!data.justification || data.justification.trim().length < 5) {
      throw httpError(400, 'JUSTIFICATION_REQUIRED', 'Indica uma justificação com pelo menos 5 caracteres sobre a despesa.');
    }
    if (!data.receiptUrl) throw httpError(400, 'RECEIPT_REQUIRED', 'É obrigatório anexar o comprovativo / fatura da despesa.');

    const request = await prisma.reimbursementRequest.create({
      data: {
        userId: data.userId,
        amount: new Prisma.Decimal(amount),
        justification: data.justification.trim(),
        receiptUrl: data.receiptUrl,
        status: 'PENDING',
      },
      include: { user: { select: userSummarySelect } },
    });

    NotificationService.adminIds()
      .then((ids) =>
        NotificationService.notify(
          ids.filter((id) => id !== data.userId),
          {
            title: '🧾 Novo pedido de reembolso',
            body: `${request.user.fullName} — ${eur(amount)}: ${request.justification.slice(0, 80)}`,
            url: '/backoffice',
            tag: 'reimbursements',
          }
        )
      )
      .catch(() => undefined);

    return mapRequest(request);
  }

  static async getMyReimbursements(userId: string) {
    const requests = await prisma.reimbursementRequest.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      include: { reviewedBy: { select: reviewerSelect } },
    });
    return requests.map(mapRequest);
  }

  static async getAllReimbursements(statusFilter?: ReimbursementStatus) {
    const requests = await prisma.reimbursementRequest.findMany({
      where: statusFilter && Object.values(ReimbursementStatus).includes(statusFilter) ? { status: statusFilter } : {},
      orderBy: { createdAt: 'desc' },
      include: { user: { select: userSummarySelect }, reviewedBy: { select: reviewerSelect } },
    });
    return requests.map(mapRequest);
  }

  static async getPendingReimbursementsCount(): Promise<number> {
    return prisma.reimbursementRequest.count({ where: { status: 'PENDING' } });
  }

  static async approveReimbursement(requestId: string, reviewerId: string, refundProofUrl: string) {
    if (!refundProofUrl) {
      throw httpError(400, 'REFUND_PROOF_REQUIRED', 'O comprovativo da devolução de dinheiro é obrigatório para aprovar o reembolso.');
    }
    const request = await prisma.reimbursementRequest.findUnique({ where: { id: requestId } });
    if (!request) throw httpError(404, 'NOT_FOUND', 'Pedido de reembolso não encontrado.');
    if (request.userId === reviewerId) throw conflictOfInterest();
    if (request.status !== 'PENDING') throw alreadyProcessed(request.status, 'pedido de reembolso');

    const updated = await prisma.$transaction(async (tx) => {
      const claimed = await tx.reimbursementRequest.updateMany({
        where: { id: requestId, status: 'PENDING' },
        data: { status: 'APPROVED', refundProofUrl, reviewedById: reviewerId, reviewedAt: new Date() },
      });
      if (claimed.count === 0) throw alreadyProcessed('APPROVED', 'pedido de reembolso');
      await AuditService.log(
        {
          actorId: reviewerId,
          action: 'REIMBURSEMENT_APPROVED',
          entityType: 'ReimbursementRequest',
          entityId: requestId,
          details: { userId: request.userId, amount: Number(request.amount) },
        },
        tx
      );
      return tx.reimbursementRequest.findUniqueOrThrow({
        where: { id: requestId },
        include: { user: { select: { id: true, fullName: true, email: true } }, reviewedBy: { select: reviewerSelect } },
      });
    });

    NotificationService.notify([updated.userId], {
      title: '✅ Reembolso aprovado',
      body: `${eur(Number(updated.amount))} — o comprovativo da transferência já está na app.`,
      url: '/wallet',
    });
    return mapRequest(updated);
  }

  static async rejectReimbursement(requestId: string, reviewerId: string, reason?: string) {
    const request = await prisma.reimbursementRequest.findUnique({ where: { id: requestId } });
    if (!request) throw httpError(404, 'NOT_FOUND', 'Pedido de reembolso não encontrado.');
    if (request.userId === reviewerId) throw conflictOfInterest();
    if (request.status !== 'PENDING') throw alreadyProcessed(request.status, 'pedido de reembolso');

    const updated = await prisma.$transaction(async (tx) => {
      const claimed = await tx.reimbursementRequest.updateMany({
        where: { id: requestId, status: 'PENDING' },
        data: {
          status: 'REJECTED',
          rejectionReason: reason?.trim() || 'Pedido de reembolso recusado pela Administração.',
          reviewedById: reviewerId,
          reviewedAt: new Date(),
        },
      });
      if (claimed.count === 0) throw alreadyProcessed('REJECTED', 'pedido de reembolso');
      await AuditService.log(
        { actorId: reviewerId, action: 'REIMBURSEMENT_REJECTED', entityType: 'ReimbursementRequest', entityId: requestId, details: { reason } },
        tx
      );
      return tx.reimbursementRequest.findUniqueOrThrow({ where: { id: requestId }, include: { reviewedBy: { select: reviewerSelect } } });
    });

    NotificationService.notify([updated.userId], {
      title: '❌ Reembolso recusado',
      body: updated.rejectionReason || 'Consulta os detalhes na app.',
      url: '/wallet',
    });
    return mapRequest(updated);
  }
}
