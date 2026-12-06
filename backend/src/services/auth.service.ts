import jwt from 'jsonwebtoken';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { resolveCareerHistory } from './user.service';
import { httpError } from '../lib/errors';
import { assertPasswordStrength, hashPassword, verifyPassword } from '../lib/password';
import { PasswordTokenService, hashToken } from './passwordToken.service';
import { EmailService } from './email.service';
import { AuditService } from './audit.service';

const userInclude = {
  department: { select: { id: true, name: true } },
  assignedDepartment: { select: { id: true, name: true } },
} satisfies Prisma.UserInclude;

type UserWithDepartments = Prisma.UserGetPayload<{ include: typeof userInclude }>;

export interface AccessTokenPayload {
  userId: string;
  role: string;
  tv: number;
}

export const toAuthUser = (user: UserWithDepartments) => ({
  id: user.id,
  email: user.email,
  fullName: user.fullName,
  role: user.role,
  departmentId: user.departmentId,
  department: user.department,
  assignedDepartmentId: user.assignedDepartmentId,
  assignedDepartment: user.assignedDepartment,
  position: user.position,
  careerHistory: resolveCareerHistory(user),
  taskgroups: user.taskgroups || [],
  mustChangePassword: user.mustChangePassword,
  avatarUrl: user.avatarUrl,
  isActive: user.isActive,
  createdAt: user.createdAt,
});

const issueTokens = (user: { id: string; role: string; tokenVersion: number }) => {
  const payload: AccessTokenPayload = { userId: user.id, role: user.role, tv: user.tokenVersion };
  return {
    accessToken: jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN }),
    refreshToken: jwt.sign({ userId: user.id, tv: user.tokenVersion }, env.JWT_REFRESH_SECRET, {
      expiresIn: env.REFRESH_TTL_DAYS * 24 * 3600,
    }),
  };
};

const invalidCredentials = () => httpError(401, 'INVALID_CREDENTIALS', 'Email ou palavra-passe incorretos');

export class AuthService {
  static async login(email: string, passwordPlain: string, ip?: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await prisma.user.findUnique({ where: { email: normalizedEmail }, include: userInclude });

    // Comparação feita sempre, para não revelar pelo tempo de resposta se o email existe
    const isMatch = await verifyPassword(passwordPlain, user?.passwordHash);

    if (!user || !user.isActive) throw invalidCredentials();

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      const minutes = Math.ceil((user.lockedUntil.getTime() - Date.now()) / 60000);
      throw httpError(
        429,
        'ACCOUNT_LOCKED',
        `Demasiadas tentativas falhadas. A conta está bloqueada durante mais ${minutes} minuto(s). Podes usar "Esqueci-me da palavra-passe".`
      );
    }

    if (!isMatch) {
      const attempts = user.failedLoginAttempts + 1;
      const lock = attempts >= env.LOGIN_MAX_FAILED_ATTEMPTS;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: lock ? 0 : attempts,
          lockedUntil: lock ? new Date(Date.now() + env.LOGIN_LOCK_MINUTES * 60000) : user.lockedUntil,
        },
      });
      if (lock) {
        await AuditService.log({ actorId: user.id, action: 'AUTH_ACCOUNT_LOCKED', entityType: 'User', entityId: user.id, ip });
      }
      throw invalidCredentials();
    }

    if (user.failedLoginAttempts > 0 || user.lockedUntil) {
      await prisma.user.update({ where: { id: user.id }, data: { failedLoginAttempts: 0, lockedUntil: null } });
    }

    return { user: toAuthUser(user), ...issueTokens(user) };
  }

  static async refresh(refreshToken: string) {
    let decoded: { userId: string; tv?: number };
    try {
      decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as { userId: string; tv?: number };
    } catch {
      throw httpError(401, 'INVALID_REFRESH_TOKEN', 'Sessão expirada ou inválida');
    }

    const user = await prisma.user.findUnique({ where: { id: decoded.userId }, include: userInclude });
    if (!user || !user.isActive || (decoded.tv ?? 0) !== user.tokenVersion) {
      throw httpError(401, 'INVALID_REFRESH_TOKEN', 'Sessão expirada ou inválida');
    }

    return { user: toAuthUser(user), ...issueTokens(user) };
  }

  static async getMe(userId: string) {
    const user = await prisma.user.findUnique({ where: { id: userId }, include: userInclude });
    if (!user) throw httpError(404, 'USER_NOT_FOUND', 'Utilizador não encontrado');
    return toAuthUser(user);
  }

  /** Termina todas as sessões do utilizador (todos os dispositivos). */
  static async revokeAllSessions(userId: string) {
    await prisma.user.update({ where: { id: userId }, data: { tokenVersion: { increment: 1 } } });
  }

  private static async setPassword(userId: string, newPassword: string) {
    return prisma.user.update({
      where: { id: userId },
      data: {
        passwordHash: await hashPassword(newPassword),
        mustChangePassword: false,
        passwordChangedAt: new Date(),
        failedLoginAttempts: 0,
        lockedUntil: null,
        tokenVersion: { increment: 1 },
      },
      include: userInclude,
    });
  }

  /** Contas antigas criadas com password temporária: obriga a definir uma nova no 1.º login. */
  static async changeFirstPassword(userId: string, newPasswordPlain: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) throw httpError(404, 'USER_NOT_FOUND', 'Utilizador não encontrado ou inativo.');
    if (!user.mustChangePassword) {
      throw httpError(403, 'PASSWORD_CHANGE_NOT_ALLOWED', 'A palavra-passe já foi definida. Usa "Alterar palavra-passe" no teu perfil.');
    }
    assertPasswordStrength(newPasswordPlain, user.email);
    const updated = await this.setPassword(userId, newPasswordPlain);
    await AuditService.log({ actorId: userId, action: 'AUTH_PASSWORD_SET_FIRST_LOGIN', entityType: 'User', entityId: userId });
    return { message: 'Palavra-passe alterada com sucesso!', user: toAuthUser(updated), ...issueTokens(updated) };
  }

  /** Alteração voluntária da palavra-passe (exige a atual). */
  static async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user || !user.isActive) throw httpError(404, 'USER_NOT_FOUND', 'Utilizador não encontrado.');
    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      throw httpError(400, 'WRONG_PASSWORD', 'A palavra-passe atual está incorreta.');
    }
    if (currentPassword === newPassword) {
      throw httpError(400, 'SAME_PASSWORD', 'A nova palavra-passe tem de ser diferente da atual.');
    }
    assertPasswordStrength(newPassword, user.email);
    const updated = await this.setPassword(userId, newPassword);
    await AuditService.log({ actorId: userId, action: 'AUTH_PASSWORD_CHANGED', entityType: 'User', entityId: userId });
    EmailService.sendPasswordChangedEmail({ to: user.email, fullName: user.fullName }).catch(() => undefined);
    return { message: 'Palavra-passe alterada. As outras sessões foram terminadas.', user: toAuthUser(updated), ...issueTokens(updated) };
  }

  /** "Esqueci-me da palavra-passe": resposta sempre igual, exista ou não o email. */
  static async requestPasswordReset(email: string, ip?: string) {
    const user = await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } });
    if (user && user.isActive) {
      // Limite: no máximo 3 pedidos por hora para a mesma conta
      const recent = await prisma.passwordToken.count({
        where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 3600 * 1000) } },
      });
      if (recent < 3) {
        const link = await PasswordTokenService.create(user.id, 'RESET');
        // Sem await: o tempo de resposta não deve revelar se o email existe
        EmailService.sendPasswordResetEmail({
          to: user.email,
          fullName: user.fullName,
          resetUrl: link.url,
          requestedByAdmin: false,
        }).catch(() => undefined);
        await AuditService.log({ actorId: user.id, action: 'AUTH_PASSWORD_RESET_REQUESTED', entityType: 'User', entityId: user.id, ip });
      }
    }
    return {
      message: 'Se o email estiver registado, vais receber em breve um link para redefinir a palavra-passe.',
    };
  }

  static async describePasswordToken(token: string) {
    const record = await PasswordTokenService.peek(token);
    if (!record) throw httpError(400, 'INVALID_TOKEN', 'Este link é inválido, já foi usado ou expirou. Pede um novo.');
    return { purpose: record.purpose, fullName: record.user.fullName, email: record.user.email, expiresAt: record.expiresAt };
  }

  /** Ativação de conta / redefinição através do link de uso único. */
  static async completePasswordToken(token: string, newPassword: string, ip?: string) {
    const record = await prisma.passwordToken.findUnique({ where: { tokenHash: hashToken(token) }, include: { user: true } });
    if (!record || record.usedAt || record.expiresAt < new Date() || !record.user.isActive) {
      throw httpError(400, 'INVALID_TOKEN', 'Este link é inválido, já foi usado ou expirou. Pede um novo.');
    }
    assertPasswordStrength(newPassword, record.user.email);

    // Marca como usado de forma atómica (evita reutilização em pedidos simultâneos)
    const consumed = await prisma.passwordToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    if (consumed.count === 0) throw httpError(400, 'INVALID_TOKEN', 'Este link já foi usado.');

    const updated = await this.setPassword(record.userId, newPassword);
    await AuditService.log({
      actorId: record.userId,
      action: record.purpose === 'ACTIVATION' ? 'AUTH_ACCOUNT_ACTIVATED' : 'AUTH_PASSWORD_RESET_COMPLETED',
      entityType: 'User',
      entityId: record.userId,
      ip,
    });
    return { message: 'Palavra-passe definida com sucesso!', user: toAuthUser(updated), ...issueTokens(updated) };
  }
}
