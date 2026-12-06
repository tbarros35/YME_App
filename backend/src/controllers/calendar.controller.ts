import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { CalendarCategory, RsvpStatus } from '@prisma/client';
import { CalendarService } from '../services/calendar.service';

const createCalendarSchema = z.object({
  title: z.string().trim().min(3, 'O título deve ter pelo menos 3 caracteres').max(150),
  description: z.string().max(5000).optional(),
  category: z.nativeEnum(CalendarCategory, { error: 'Categoria inválida' }),
  startTime: z.string().min(5, 'Data de início obrigatória'),
  endTime: z.string().min(5, 'Data de fim obrigatória'),
  location: z.string().max(200).optional(),
});

const rsvpSchema = z.object({ status: z.nativeEnum(RsvpStatus).nullable() });

export class CalendarController {
  static async getEvents(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const category = req.query.category as CalendarCategory | undefined;
      const month = req.query.month ? parseInt(req.query.month as string, 10) : undefined;
      const year = req.query.year ? parseInt(req.query.year as string, 10) : undefined;
      const events = await CalendarService.getEvents({ category, month, year, userId: req.user!.id });
      res.status(200).json({ events });
    } catch (error) {
      next(error);
    }
  }

  static async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const validated = createCalendarSchema.parse(req.body);
      const event = await CalendarService.createEvent(validated, req.user!.id);
      res.status(201).json({ message: 'Evento criado com sucesso', event });
    } catch (error) {
      next(error);
    }
  }

  static async delete(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json(await CalendarService.deleteEvent(req.params.id, req.user!.id));
    } catch (error) {
      next(error);
    }
  }

  static async setRsvp(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { status } = rsvpSchema.parse(req.body);
      res.status(200).json(await CalendarService.setRsvp(req.params.id, req.user!.id, status));
    } catch (error) {
      next(error);
    }
  }

  static async getAttendees(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json({ attendees: await CalendarService.getAttendees(req.params.id) });
    } catch (error) {
      next(error);
    }
  }

  static async getFeedUrl(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json(await CalendarService.getFeedUrl(req.user!.id, req.method === 'POST'));
    } catch (error) {
      next(error);
    }
  }

  /** Feed público protegido por um token secreto por membro (as apps de calendário não enviam login). */
  static async getFeed(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const token = req.params.token.replace(/\.ics$/, '');
      const ics = /^[A-Za-z0-9_-]{20,64}$/.test(token) ? await CalendarService.getFeedByToken(token) : null;
      if (!ics) {
        res.status(404).type('text/plain').send('Calendário não encontrado');
        return;
      }
      res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
      res.setHeader('Content-Disposition', 'inline; filename="yme.ics"');
      res.setHeader('Cache-Control', 'private, max-age=900');
      res.status(200).send(ics);
    } catch (error) {
      next(error);
    }
  }
}
