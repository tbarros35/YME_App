import crypto from 'crypto';
import { prisma } from '../config/prisma';
import { Prisma, Role } from '@prisma/client';
import { EmailService } from './email.service';
import { PasswordTokenService } from './passwordToken.service';
import { AuditService } from './audit.service';
import { hashPassword } from '../lib/password';
import { httpError } from '../lib/errors';
import { deleteUploadedFile } from '../middlewares/upload';

/** Hash de uma password aleatória que ninguém conhece: a conta só fica utilizável depois de ativada pelo link. */
const unusablePasswordHash = () => hashPassword(crypto.randomBytes(32).toString('hex'));

const departmentsInclude = {
  department: { select: { id: true, name: true } },
  assignedDepartment: { select: { id: true, name: true } },
} satisfies Prisma.UserInclude;

const memberSelect = {
  id: true,
  email: true,
  fullName: true,
  role: true,
  position: true,
  careerHistory: true,
  taskgroups: true,
  isActive: true,
  mustChangePassword: true,
  passwordChangedAt: true,
  departmentId: true,
  department: { select: { id: true, name: true } },
  assignedDepartmentId: true,
  assignedDepartment: { select: { id: true, name: true } },
  createdAt: true,
} satisfies Prisma.UserSelect;

export function resolveCareerHistory(user: {
  position?: string;
  role?: Role | string;
  department?: { name: string } | null;
  careerHistory?: string[];
}): string[] {
  if (user.careerHistory && user.careerHistory.length > 0) {
    return user.careerHistory;
  }

  const dept = user.department?.name || 'YME';
  const pos = (user.position || '').trim();
  const lowerPos = pos.toLowerCase();
  const isExBo =
    dept === 'Executive Board' ||
    ['ceo', 'coo', 'cmo'].some((r) => lowerPos === r || lowerPos.includes(r)) ||
    user.role === Role.ADMIN ||
    user.role === 'ADMIN';

  if (isExBo) {
    return [`Trainee of Brand Strategy`, `Junior Consultant of Brand Strategy`, `Head of Brand Strategy`, pos.toUpperCase() || 'Executive Board'];
  }
  if (lowerPos === 'trainee') return [`Trainee of ${dept}`];
  if (lowerPos === 'junior consultant') return [`Trainee of ${dept}`, `Junior Consultant of ${dept}`];
  if (lowerPos === 'senior consultant') {
    return [`Trainee of ${dept}`, `Junior Consultant of ${dept}`, `Senior Consultant of ${dept}`];
  }
  if (lowerPos === 'manager') {
    return [`Trainee of ${dept}`, `Junior Consultant of ${dept}`, `Senior Consultant of ${dept}`, `Manager of ${dept}`];
  }
  if (lowerPos === 'head' || user.role === Role.DIRECTOR || user.role === 'DIRECTOR') {
    return [
      `Trainee of ${dept}`,
      `Junior Consultant of ${dept}`,
      `Senior Consultant of ${dept}`,
      `Manager of ${dept}`,
      `Head of ${dept}`,
    ];
  }
  return [`${pos || 'Membro'} of ${dept}`];
}

const toPublicMember = (u: Prisma.UserGetPayload<{ include: typeof departmentsInclude }>) => ({
  id: u.id,
  email: u.email,
  fullName: u.fullName,
  role: u.role,
  position: u.position,
  careerHistory: resolveCareerHistory(u),
  taskgroups: u.taskgroups,
  department: u.department,
  assignedDepartment: u.assignedDepartment,
  assignedDepartmentId: u.assignedDepartmentId,
  mustChangePassword: u.mustChangePassword,
  avatarUrl: u.avatarUrl,
  isActive: u.isActive,
  createdAt: u.createdAt,
});

export class UserService {
  static async getAllUsers() {
    const users = await prisma.user.findMany({
      select: memberSelect,
      orderBy: [{ isActive: 'desc' }, { fullName: 'asc' }],
    });
    return users.map(({ passwordChangedAt, ...u }) => ({
      ...u,
      careerHistory: resolveCareerHistory(u),
      // true enquanto o membro ainda não usou o link de ativação
      pendingActivation: !passwordChangedAt && !u.mustChangePassword,
    }));
  }

  static async getUserById(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: memberSelect });
    if (!user) throw httpError(404, 'NOT_FOUND', 'Membro não encontrado');
    const { passwordChangedAt, ...rest } = user;
    return { ...rest, careerHistory: resolveCareerHistory(user), pendingActivation: !passwordChangedAt && !user.mustChangePassword };
  }

  static async createUser(data: {
    actorId: string;
    email: string;
    fullName: string;
    departmentId: string;
    assignedDepartmentId?: string | null;
    position: string;
    role?: Role;
    taskgroups?: string[];
    careerHistory?: string[];
    highestPreviousPosition?: 'NONE' | 'TRAINEE' | 'JUNIOR_CONSULTANT';
    previousPositions?: string[];
  }) {
    const normalizedEmail = data.email.trim().toLowerCase();

    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) throw httpError(409, 'USER_EXISTS', 'Já existe um membro registado com este email.');

    const dept = await prisma.department.findUnique({ where: { id: data.departmentId } });
    if (!dept) throw httpError(404, 'DEPARTMENT_NOT_FOUND', 'Departamento selecionado não existe.');

    const isExBoDept = dept.name === 'Executive Board';
    // Executive Board → sempre ADMIN; Heads → DIRECTOR; restantes → MEMBER
    const assignedRole: Role = isExBoDept ? Role.ADMIN : data.position === 'Head' ? Role.DIRECTOR : Role.MEMBER;

    let computedCareerHistory: string[] = [];
    if (data.careerHistory && data.careerHistory.length > 0) {
      computedCareerHistory = data.careerHistory;
    } else if (isExBoDept) {
      computedCareerHistory =
        data.previousPositions && data.previousPositions.length > 0
          ? [...data.previousPositions, data.position]
          : [`Trainee of Brand Strategy`, `Junior Consultant of Brand Strategy`, `Head of Brand Strategy`, data.position];
    } else if (data.position === 'Head' || assignedRole === Role.DIRECTOR) {
      const headTitle = `Head of ${dept.name}`;
      if (data.highestPreviousPosition === 'NONE') computedCareerHistory = [headTitle];
      else if (data.highestPreviousPosition === 'TRAINEE') computedCareerHistory = [`Trainee of ${dept.name}`, headTitle];
      else {
        computedCareerHistory = [
          `Trainee of ${dept.name}`,
          `Junior Consultant of ${dept.name}`,
          `Senior Consultant of ${dept.name}`,
          `Manager of ${dept.name}`,
          headTitle,
        ];
      }
    } else {
      const posLower = data.position.toLowerCase();
      if (posLower === 'manager') {
        computedCareerHistory = [
          `Trainee of ${dept.name}`,
          `Junior Consultant of ${dept.name}`,
          `Senior Consultant of ${dept.name}`,
          `Manager of ${dept.name}`,
        ];
      } else if (posLower.includes('senior consultant')) {
        computedCareerHistory = [`Trainee of ${dept.name}`, `Junior Consultant of ${dept.name}`, `Senior Consultant of ${dept.name}`];
      } else if (posLower.includes('junior consultant')) {
        computedCareerHistory = [`Trainee of ${dept.name}`, `Junior Consultant of ${dept.name}`];
      } else if (posLower.includes('trainee')) {
        computedCareerHistory = [`Trainee of ${dept.name}`];
      } else {
        computedCareerHistory = [`${data.position} of ${dept.name}`];
      }
    }

    const newUser = await prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash: await unusablePasswordHash(),
        fullName: data.fullName.trim(),
        departmentId: data.departmentId,
        assignedDepartmentId: data.assignedDepartmentId || null,
        position: data.position,
        role: assignedRole,
        taskgroups: data.taskgroups || [],
        careerHistory: computedCareerHistory,
        isActive: true,
        mustChangePassword: false,
      },
      include: departmentsInclude,
    });

    await prisma.timelineEvent.create({
      data: {
        userId: newUser.id,
        title: 'Entrada na YME',
        category: 'RECRUITMENT',
        roleStep: computedCareerHistory[0] || `${newUser.position} of ${newUser.department.name}`,
        description: `Admissão oficial no departamento de ${newUser.department.name} como ${newUser.position}.`,
        eventDate: new Date(),
      },
    });

    // Link de ativação de uso único (o membro escolhe a própria palavra-passe)
    const activation = await PasswordTokenService.create(newUser.id, 'ACTIVATION');
    const emailSent = await EmailService.sendActivationEmail({
      to: newUser.email,
      fullName: newUser.fullName,
      departmentName: newUser.department.name,
      position: newUser.position,
      activationUrl: activation.url,
    });
    await AuditService.log({
      actorId: data.actorId,
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: newUser.id,
      details: { email: newUser.email, role: newUser.role, position: newUser.position, department: newUser.department.name },
    });

    return {
      ...toPublicMember(newUser),
      // Se o email não puder ser enviado (SMTP não configurado), o admin recebe o link para o partilhar em mão
      activation: { emailSent, url: emailSent ? null : activation.url, expiresAt: activation.expiresAt },
    };
  }

  static async updateUser(
    userId: string,
    data: {
      fullName?: string;
      departmentId?: string;
      assignedDepartmentId?: string | null;
      position?: string;
      role?: Role;
      taskgroups?: string[];
      careerHistory?: string[];
      isActive?: boolean;
    },
    actorId: string
  ) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw httpError(404, 'NOT_FOUND', 'Membro não encontrado.');

    if (userId === actorId && (data.isActive === false || (data.role && data.role !== user.role))) {
      throw httpError(400, 'CANNOT_MODIFY_SELF', 'Não podes desativar nem alterar o teu próprio perfil de acesso.');
    }

    if (data.departmentId) {
      const dept = await prisma.department.findUnique({ where: { id: data.departmentId } });
      if (!dept) throw httpError(404, 'DEPARTMENT_NOT_FOUND', 'Departamento inválido.');
    }

    // Desativar ou mudar o perfil de acesso termina as sessões abertas do membro
    const revokeSessions = data.isActive === false || (data.role !== undefined && data.role !== user.role);

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.fullName ? { fullName: data.fullName.trim() } : {}),
        ...(data.departmentId ? { departmentId: data.departmentId } : {}),
        ...(data.assignedDepartmentId !== undefined ? { assignedDepartmentId: data.assignedDepartmentId } : {}),
        ...(data.position ? { position: data.position } : {}),
        ...(data.role ? { role: data.role } : {}),
        ...(data.taskgroups !== undefined ? { taskgroups: data.taskgroups } : {}),
        ...(data.careerHistory !== undefined ? { careerHistory: data.careerHistory } : {}),
        ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
        ...(revokeSessions ? { tokenVersion: { increment: 1 } } : {}),
      },
      include: departmentsInclude,
    });

    await AuditService.log({ actorId, action: 'USER_UPDATED', entityType: 'User', entityId: userId, details: { changes: data } });
    return toPublicMember(updated);
  }

  /**
   * Redefinição pedida por um admin: a password atual deixa de funcionar, as sessões são terminadas
   * e o membro recebe um link para escolher uma nova. Nunca enviamos passwords por email.
   */
  static async sendPasswordReset(userId: string, actorId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, include: { department: true } });
    if (!user) throw httpError(404, 'NOT_FOUND', 'Membro não encontrado.');
    if (!user.isActive) throw httpError(400, 'USER_INACTIVE', 'O membro está desativado.');

    // Conta nunca ativada → reenvia link de ativação (72h); caso contrário link de reset (1h)
    const neverActivated = !user.passwordChangedAt;
    await prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: await unusablePasswordHash(),
        mustChangePassword: false,
        tokenVersion: { increment: 1 },
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });

    const link = await PasswordTokenService.create(userId, neverActivated ? 'ACTIVATION' : 'RESET');
    const emailSent = neverActivated
      ? await EmailService.sendActivationEmail({
          to: user.email,
          fullName: user.fullName,
          departmentName: user.department.name,
          position: user.position,
          activationUrl: link.url,
        })
      : await EmailService.sendPasswordResetEmail({
          to: user.email,
          fullName: user.fullName,
          resetUrl: link.url,
          requestedByAdmin: true,
        });

    await AuditService.log({
      actorId,
      action: neverActivated ? 'USER_ACTIVATION_RESENT' : 'USER_PASSWORD_RESET_BY_ADMIN',
      entityType: 'User',
      entityId: userId,
    });

    return {
      message: emailSent
        ? `Foi enviado um link para ${user.email} definir uma nova palavra-passe.`
        : 'O email não pôde ser enviado (SMTP não configurado). Partilha o link abaixo diretamente com o membro.',
      emailSent,
      url: emailSent ? null : link.url,
      expiresAt: link.expiresAt,
    };
  }

  static async updateAvatar(userId: string, avatarUrl: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) {
      deleteUploadedFile(avatarUrl);
      throw httpError(404, 'NOT_FOUND', 'Membro não encontrado.');
    }
    if (user.avatarUrl && user.avatarUrl !== avatarUrl) deleteUploadedFile(user.avatarUrl);

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { avatarUrl },
      include: departmentsInclude,
    });
    return toPublicMember(updated);
  }

  /**
   * Apaga o membro e TODOS os seus dados pessoais (RGPD: direito ao apagamento),
   * incluindo os ficheiros em disco (relatórios SAD, faturas, comprovativos, avatar).
   * Para quem sai da YME mas cujos registos ainda são precisos, usar "desativar".
   */
  static async deleteUser(userId: string, actorId: string) {
    if (userId === actorId) throw httpError(400, 'CANNOT_DELETE_SELF', 'Não podes apagar a tua própria conta.');
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        evaluations: { select: { reportPdfUrl: true } },
        reimbursementRequests: { select: { receiptUrl: true, refundProofUrl: true } },
      },
    });
    if (!user) throw httpError(404, 'NOT_FOUND', 'Membro não encontrado.');

    const files = [
      user.avatarUrl,
      ...user.evaluations.map((e) => e.reportPdfUrl),
      ...user.reimbursementRequests.flatMap((r) => [r.receiptUrl, r.refundProofUrl]),
    ];

    await prisma.$transaction(async (tx) => {
      // Pedidos revistos por este membro ficam sem revisor (não apagamos dados de outros membros)
      await tx.walletRequest.updateMany({ where: { reviewedById: userId }, data: { reviewedById: null } });
      await tx.reimbursementRequest.updateMany({ where: { reviewedById: userId }, data: { reviewedById: null } });
      await tx.user.delete({ where: { id: userId } });
    });
    files.forEach((f) => deleteUploadedFile(f));

    await AuditService.log({
      actorId,
      action: 'USER_DELETED',
      entityType: 'User',
      entityId: userId,
      details: { fullName: user.fullName, filesRemoved: files.filter(Boolean).length },
    });
    return { message: `Membro ${user.fullName} e todos os seus dados foram apagados.` };
  }

  /** RGPD: direito de acesso / portabilidade. Devolve todos os dados pessoais do membro em JSON. */
  static async exportMyData(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        position: true,
        careerHistory: true,
        taskgroups: true,
        avatarUrl: true,
        isActive: true,
        createdAt: true,
        passwordChangedAt: true,
        department: { select: { name: true } },
        assignedDepartment: { select: { name: true } },
        evaluations: { select: { term: true, score: true, feedbackNotes: true, reportPdfUrl: true, createdAt: true } },
        transactions: { select: { amount: true, type: true, description: true, createdAt: true } },
        walletRequests: {
          select: { amount: true, justification: true, status: true, rejectionReason: true, createdAt: true, reviewedAt: true },
        },
        reimbursementRequests: {
          select: {
            amount: true,
            justification: true,
            status: true,
            rejectionReason: true,
            receiptUrl: true,
            refundProofUrl: true,
            createdAt: true,
          },
        },
        timeline: { select: { title: true, category: true, description: true, roleStep: true, eventDate: true } },
        supportTickets: {
          select: {
            subject: true,
            category: true,
            status: true,
            createdAt: true,
            messages: { select: { content: true, createdAt: true, senderId: true } },
          },
        },
        eventRsvps: { select: { status: true, event: { select: { title: true, startTime: true } } } },
        pushSubscriptions: { select: { userAgent: true, createdAt: true } },
      },
    });
    if (!user) throw httpError(404, 'NOT_FOUND', 'Membro não encontrado.');
    return { exportedAt: new Date().toISOString(), data: user };
  }

  /** Contactos úteis visíveis para todos os membros: Executive Board, RH e Legal & Finance (Heads e Managers). */
  static async getContacts() {
    const users = await prisma.user.findMany({
      where: {
        isActive: true,
        OR: [
          { department: { name: 'Executive Board' } },
          { department: { name: { in: ['Human Resources', 'Legal & Finance'] } }, position: { in: ['Head', 'Manager'] } },
        ],
      },
      select: { id: true, fullName: true, email: true, position: true, avatarUrl: true, department: { select: { name: true } } },
      orderBy: { fullName: 'asc' },
    });
    const byDept = (name: string) => users.filter((u) => u.department.name === name);
    return [
      { key: 'executive', title: 'Executive Board', description: 'Dúvidas gerais e decisões da Direção', members: byDept('Executive Board') },
      { key: 'hr', title: 'Recursos Humanos', description: 'Avaliações SAD, integração e bem-estar', members: byDept('Human Resources') },
      { key: 'legal', title: 'Legal & Finance', description: 'Saldo da carteira, reembolsos e pagamentos', members: byDept('Legal & Finance') },
    ];
  }

  static async getDepartments() {
    return prisma.department.findMany({ orderBy: { name: 'asc' } });
  }

  static async getDashboardSummary(userId: string) {
    const [balanceAgg, pendingAgg, sadEvaluations, nextEvent, totalMilestones] = await Promise.all([
      prisma.walletTransaction.aggregate({ where: { userId }, _sum: { amount: true } }),
      prisma.walletRequest.aggregate({ where: { userId, status: 'PENDING' }, _sum: { amount: true } }),
      prisma.evaluationSAD.findMany({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, term: true, score: true, reportPdfUrl: true },
      }),
      prisma.calendarEvent.findFirst({ where: { endTime: { gte: new Date() } }, orderBy: { startTime: 'asc' } }),
      prisma.timelineEvent.count({ where: { userId } }),
    ]);

    const balance = Math.round(Number(balanceAgg._sum.amount ?? 0) * 100) / 100;
    const pendingAmount = Math.round(Number(pendingAgg._sum.amount ?? 0) * 100) / 100;
    const totalSadCount = sadEvaluations.length;
    const sadAverage =
      totalSadCount > 0
        ? Number((sadEvaluations.reduce((acc, curr) => acc + Number(curr.score), 0) / totalSadCount).toFixed(2))
        : null;

    return {
      balance,
      pendingAmount,
      availableBalance: Math.round((balance - pendingAmount) * 100) / 100,
      sadAverage,
      totalSadCount,
      latestSad:
        totalSadCount > 0
          ? {
              id: sadEvaluations[0].id,
              term: sadEvaluations[0].term,
              score: Number(sadEvaluations[0].score),
              reportPdfUrl: sadEvaluations[0].reportPdfUrl,
            }
          : null,
      nextEvent: nextEvent
        ? {
            id: nextEvent.id,
            title: nextEvent.title,
            category: nextEvent.category,
            startTime: nextEvent.startTime,
            endTime: nextEvent.endTime,
            location: nextEvent.location,
          }
        : null,
      totalMilestones,
    };
  }
}
