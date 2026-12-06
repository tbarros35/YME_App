import { Router } from 'express';
import { CalendarController } from '../controllers/calendar.controller';
import { authenticate, requireRole, requireCalendarCreatePermission, canCreateAnyCalendarEvent } from '../middlewares/auth';
import { Role } from '@prisma/client';
import { createLimiter } from '../lib/rateLimit';

const router = Router();

// Feed .ics (sem login, protegido por token pessoal) — tem de vir antes de rotas com :id
router.get('/feed/:token', createLimiter(15, 120, 'Demasiados pedidos.'), CalendarController.getFeed);

router.get('/', authenticate, CalendarController.getEvents);
router.get('/feed-url', authenticate, CalendarController.getFeedUrl);
router.post('/feed-url', authenticate, CalendarController.getFeedUrl); // gera um novo link (revoga o anterior)

// Criação: Admin, RH (HR_ACTIVITY), CSR (CSR_ACTIVITY), Partnerships (OPEN_DAY)
router.post('/', authenticate, requireCalendarCreatePermission, CalendarController.create);

// Presenças
router.put('/:id/rsvp', authenticate, CalendarController.setRsvp);
router.get(
  '/:id/attendees',
  authenticate,
  (req, res, next) => {
    if (canCreateAnyCalendarEvent(req.user)) return next();
    res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Apenas organizadores podem ver a lista de presenças.' } });
  },
  CalendarController.getAttendees
);

// Remoção: apenas Executive Board
router.delete('/:id', authenticate, requireRole(Role.ADMIN), CalendarController.delete);

export default router;
