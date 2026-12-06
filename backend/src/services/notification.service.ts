import webpush from 'web-push';
import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';
import { env } from '../config/env';

export interface PushPayload {
  title: string;
  body: string;
  url?: string; // caminho dentro da app, ex.: "/wallet"
  tag?: string;
}

let configured = false;
const ensureConfigured = () => {
  if (configured) return true;
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return false;
  webpush.setVapidDetails(env.VAPID_SUBJECT, env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY);
  configured = true;
  return true;
};

/**
 * Notificações push (Web Push / VAPID). Funcionam em Android, desktop e iOS ≥ 16.4
 * (no iPhone só com a app instalada no ecrã principal).
 * Se as chaves VAPID não estiverem definidas, as notificações são simplesmente ignoradas.
 */
export class NotificationService {
  static isEnabled() {
    return ensureConfigured();
  }

  static getPublicKey() {
    return env.VAPID_PUBLIC_KEY || null;
  }

  static async subscribe(
    userId: string,
    sub: { endpoint: string; keys: { p256dh: string; auth: string } },
    userAgent?: string
  ) {
    await prisma.pushSubscription.upsert({
      where: { endpoint: sub.endpoint },
      update: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent },
      create: { userId, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, userAgent },
    });
  }

  static async unsubscribe(userId: string, endpoint: string) {
    await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } });
  }

  static async countForUser(userId: string) {
    return prisma.pushSubscription.count({ where: { userId } });
  }

  static async sendToUsers(userIds: string[], payload: PushPayload) {
    if (!ensureConfigured() || userIds.length === 0) return;
    const subs = await prisma.pushSubscription.findMany({ where: { userId: { in: [...new Set(userIds)] } } });
    const body = JSON.stringify(payload);

    await Promise.all(
      subs.map(async (s) => {
        try {
          await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, {
            TTL: 60 * 60 * 24,
          });
        } catch (err: any) {
          // 404/410: subscrição expirada ou removida pelo utilizador
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => undefined);
          } else {
            console.error('[Push] Falha ao enviar notificação:', err?.statusCode || err?.message);
          }
        }
      })
    );
  }

  /** Dispara sem bloquear o pedido HTTP. */
  static notify(userIds: string[], payload: PushPayload) {
    this.sendToUsers(userIds, payload).catch((err) => console.error('[Push]', err));
  }

  static async findUserIds(where: Prisma.UserWhereInput) {
    const users = await prisma.user.findMany({ where: { isActive: true, ...where }, select: { id: true } });
    return users.map((u) => u.id);
  }

  /** Quem revê pedidos de saldo: Admins + membros de Legal & Finance. */
  static async walletReviewerIds() {
    return this.findUserIds({ OR: [{ role: 'ADMIN' }, { department: { name: 'Legal & Finance' } }] });
  }

  static async adminIds() {
    return this.findUserIds({ role: 'ADMIN' });
  }

  static async allMemberIds() {
    return this.findUserIds({});
  }

  /** Lembretes de eventos: corre periodicamente e avisa todos os membros dos eventos das próximas 24h. */
  static startEventReminderJob() {
    if (env.isTest) return;
    const run = async () => {
      try {
        const now = new Date();
        const in24h = new Date(now.getTime() + 24 * 3600 * 1000);
        const events = await prisma.calendarEvent.findMany({
          where: { startTime: { gte: now, lte: in24h }, reminderSentAt: null },
        });
        if (events.length === 0) return;
        const memberIds = await this.allMemberIds();
        for (const ev of events) {
          // Marca primeiro para não repetir caso existam várias instâncias do servidor
          const claimed = await prisma.calendarEvent.updateMany({
            where: { id: ev.id, reminderSentAt: null },
            data: { reminderSentAt: new Date() },
          });
          if (claimed.count === 0) continue;
          const when = ev.startTime.toLocaleString('pt-PT', {
            timeZone: 'Europe/Lisbon',
            weekday: 'short',
            day: '2-digit',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          });
          await this.sendToUsers(memberIds, {
            title: `📅 Lembrete: ${ev.title}`,
            body: `${when}${ev.location ? ` · ${ev.location}` : ''}`,
            url: '/calendar',
            tag: `event-${ev.id}`,
          });
        }
      } catch (err) {
        console.error('[Push] Erro no job de lembretes:', err);
      }
    };
    setTimeout(run, 30 * 1000);
    setInterval(run, 30 * 60 * 1000).unref();
  }
}
