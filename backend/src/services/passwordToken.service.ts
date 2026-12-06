import crypto from 'crypto';
import { PasswordTokenPurpose } from '@prisma/client';
import { prisma } from '../config/prisma';
import { env } from '../config/env';

const TTL_HOURS: Record<PasswordTokenPurpose, number> = {
  ACTIVATION: 72,
  RESET: 1,
};

export const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export class PasswordTokenService {
  /**
   * Cria um link de uso único. Invalida os links anteriores do mesmo utilizador.
   * Devolve o token em claro (só existe neste momento; na BD fica apenas o hash).
   */
  static async create(userId: string, purpose: PasswordTokenPurpose) {
    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + TTL_HOURS[purpose] * 3600 * 1000);

    await prisma.$transaction([
      prisma.passwordToken.updateMany({
        where: { userId, usedAt: null },
        data: { usedAt: new Date() },
      }),
      prisma.passwordToken.create({
        data: { userId, tokenHash: hashToken(token), purpose, expiresAt },
      }),
    ]);

    return {
      token,
      expiresAt,
      url: `${env.APP_URL}/definir-password?token=${encodeURIComponent(token)}`,
    };
  }

  /** Valida o token sem o consumir (para o ecrã mostrar o nome / tipo de link). */
  static async peek(token: string) {
    const record = await prisma.passwordToken.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: { select: { fullName: true, email: true, isActive: true } } },
    });
    if (!record || record.usedAt || record.expiresAt < new Date() || !record.user.isActive) return null;
    return record;
  }
}
