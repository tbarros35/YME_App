import crypto from 'crypto';
import { prisma } from '../config/prisma';
import { env } from '../config/env';
import { CalendarCategory, CalendarEvent, Prisma, RsvpStatus } from '@prisma/client';
import { httpError } from '../lib/errors';
import { AuditService } from './audit.service';
import { NotificationService } from './notification.service';

const CATEGORY_LABELS: Record<CalendarCategory, string> = {
  GENERAL_ASSEMBLY: 'Assembleia Geral',
  GENERAL_MEETING: 'Reunião Geral',
  FORMATION: 'Formação',
  TEAMBUILDING: 'Teambuilding',
  DEADLINE: 'Prazo',
  HR_ACTIVITY: 'Atividade RH',
  CSR_ACTIVITY: 'Atividade CSR',
  OPEN_DAY: 'Open Day',
  OTHER: 'Outro',
};

/** Escapa texto segundo o RFC 5545 */
const icsEscape = (value: string) => value.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, (m) => `\\${m}`);
const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Linhas ICS com mais de 75 octetos têm de ser "dobradas" */
const foldLine = (line: string) => {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest, 'utf8') > 75) {
    let cut = 75;
    while (Buffer.byteLength(rest.slice(0, cut), 'utf8') > 75) cut--;
    out.push(rest.slice(0, cut));
    rest = ' ' + rest.slice(cut);
  }
  out.push(rest);
  return out.join('\r\n');
};

export const buildIcs = (events: CalendarEvent[], calendarName = 'YME - Calendário Associativo') => {
  const now = icsDate(new Date());
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//YME//YME APP//PT',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsEscape(calendarName)}`,
    'X-WR-TIMEZONE:Europe/Lisbon',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
  ];
  for (const ev of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${ev.id}@yme.pt`,
      `DTSTAMP:${now}`,
      `DTSTART:${icsDate(ev.startTime)}`,
      `DTEND:${icsDate(ev.endTime > ev.startTime ? ev.endTime : new Date(ev.startTime.getTime() + 3600 * 1000))}`,
      `SUMMARY:${icsEscape(ev.title)}`,
      `CATEGORIES:${icsEscape(CATEGORY_LABELS[ev.category])}`,
      ...(ev.description ? [`DESCRIPTION:${icsEscape(ev.description)}`] : []),
      ...(ev.location ? [`LOCATION:${icsEscape(ev.location)}`] : []),
      `URL:${env.APP_URL}/calendar`,
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
};

export class CalendarService {
  static async getEvents(filters: { category?: CalendarCategory; month?: number; year?: number; userId?: string }) {
    const whereClause: Prisma.CalendarEventWhereInput = {};
    if (filters.category && Object.values(CalendarCategory).includes(filters.category)) {
      whereClause.category = filters.category;
    }
    if (filters.year !== undefined && filters.month !== undefined) {
      whereClause.startTime = {
        gte: new Date(Date.UTC(filters.year, filters.month - 1, 1)),
        lte: new Date(Date.UTC(filters.year, filters.month, 0, 23, 59, 59, 999)),
      };
    } else if (filters.year !== undefined) {
      whereClause.startTime = {
        gte: new Date(Date.UTC(filters.year, 0, 1)),
        lte: new Date(Date.UTC(filters.year, 11, 31, 23, 59, 59, 999)),
      };
    }

    const events = await prisma.calendarEvent.findMany({
      where: whereClause,
      orderBy: { startTime: 'asc' },
      include: { rsvps: { select: { userId: true, status: true } } },
    });

    return events.map(({ rsvps, ...ev }) => ({
      ...ev,
      rsvpCounts: {
        GOING: rsvps.filter((r) => r.status === 'GOING').length,
        MAYBE: rsvps.filter((r) => r.status === 'MAYBE').length,
        NOT_GOING: rsvps.filter((r) => r.status === 'NOT_GOING').length,
      },
      myRsvp: rsvps.find((r) => r.userId === filters.userId)?.status ?? null,
    }));
  }

  static async createEvent(
    data: {
      title: string;
      description?: string;
      category: CalendarCategory;
      startTime: string | Date;
      endTime: string | Date;
      location?: string;
    },
    actorId: string
  ) {
    const start = new Date(data.startTime);
    const end = new Date(data.endTime);
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw httpError(400, 'INVALID_DATE', 'Formato de data de início ou fim inválido');
    }
    if (end < start) throw httpError(400, 'INVALID_DATE', 'A data de fim não pode ser anterior à de início.');

    const event = await prisma.calendarEvent.create({
      data: {
        title: data.title,
        description: data.description || null,
        category: data.category,
        startTime: start,
        endTime: end,
        location: data.location || null,
        // Eventos criados a menos de 24h já são anunciados agora; não precisam de lembrete
        reminderSentAt: start.getTime() - Date.now() < 24 * 3600 * 1000 ? new Date() : null,
      },
    });

    await AuditService.log({ actorId, action: 'CALENDAR_EVENT_CREATED', entityType: 'CalendarEvent', entityId: event.id, details: { title: event.title } });

    if (start > new Date()) {
      const when = start.toLocaleString('pt-PT', {
        timeZone: 'Europe/Lisbon',
        weekday: 'short',
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
      NotificationService.allMemberIds()
        .then((ids) =>
          NotificationService.notify(
            ids.filter((id) => id !== actorId),
            { title: `📅 Novo evento: ${event.title}`, body: `${when}${event.location ? ` · ${event.location}` : ''}`, url: '/calendar' }
          )
        )
        .catch(() => undefined);
    }
    return event;
  }

  static async deleteEvent(id: string, actorId: string) {
    const existing = await prisma.calendarEvent.findUnique({ where: { id } });
    if (!existing) throw httpError(404, 'NOT_FOUND', 'Evento de calendário não encontrado');
    await prisma.calendarEvent.delete({ where: { id } });
    await AuditService.log({ actorId, action: 'CALENDAR_EVENT_DELETED', entityType: 'CalendarEvent', entityId: id, details: { title: existing.title } });
    return { message: 'Evento de calendário excluído com sucesso' };
  }

  static async setRsvp(eventId: string, userId: string, status: RsvpStatus | null) {
    const event = await prisma.calendarEvent.findUnique({ where: { id: eventId } });
    if (!event) throw httpError(404, 'NOT_FOUND', 'Evento não encontrado');
    if (event.endTime < new Date()) throw httpError(400, 'EVENT_FINISHED', 'Este evento já terminou.');

    if (status === null) {
      await prisma.eventRsvp.deleteMany({ where: { eventId, userId } });
    } else {
      await prisma.eventRsvp.upsert({
        where: { eventId_userId: { eventId, userId } },
        update: { status },
        create: { eventId, userId, status },
      });
    }
    return { eventId, myRsvp: status };
  }

  /** Lista de presenças (para quem organiza: Admin/RH/CSR/Partnerships). */
  static async getAttendees(eventId: string) {
    const rsvps = await prisma.eventRsvp.findMany({
      where: { eventId },
      include: { user: { select: { id: true, fullName: true, position: true, department: { select: { name: true } } } } },
      orderBy: { updatedAt: 'asc' },
    });
    return rsvps.map((r) => ({ status: r.status, user: r.user, updatedAt: r.updatedAt }));
  }

  /** URL secreto e pessoal para subscrever o calendário (Google Calendar, Apple, Outlook). */
  static async getFeedUrl(userId: string, regenerate = false) {
    const user = await prisma.user.findUnique({ where: { id: userId }, select: { calendarToken: true } });
    let token = user?.calendarToken;
    if (!token || regenerate) {
      token = crypto.randomBytes(24).toString('base64url');
      await prisma.user.update({ where: { id: userId }, data: { calendarToken: token } });
    }
    return { url: `${env.APP_URL}/api/calendar/feed/${token}.ics` };
  }

  static async getFeedByToken(token: string) {
    const user = await prisma.user.findUnique({ where: { calendarToken: token }, select: { isActive: true } });
    if (!user || !user.isActive) return null;
    const since = new Date(Date.now() - 90 * 24 * 3600 * 1000);
    const events = await prisma.calendarEvent.findMany({ where: { endTime: { gte: since } }, orderBy: { startTime: 'asc' } });
    return buildIcs(events);
  }
}
