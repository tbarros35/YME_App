import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middlewares/auth';
import { NotificationService } from '../services/notification.service';

const router = Router();

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(1000),
  keys: z.object({ p256dh: z.string().min(10).max(200), auth: z.string().min(8).max(100) }),
});

router.get('/public-key', authenticate, async (req, res, next) => {
  try {
    res.json({
      enabled: NotificationService.isEnabled(),
      publicKey: NotificationService.getPublicKey(),
      subscriptions: await NotificationService.countForUser(req.user!.id),
    });
  } catch (err) {
    next(err);
  }
});

router.post('/subscribe', authenticate, async (req, res, next) => {
  try {
    const sub = subscriptionSchema.parse(req.body);
    await NotificationService.subscribe(req.user!.id, sub, req.headers['user-agent']?.slice(0, 300));
    res.status(201).json({ message: 'Notificações ativadas neste dispositivo.' });
  } catch (err) {
    next(err);
  }
});

router.post('/unsubscribe', authenticate, async (req, res, next) => {
  try {
    const { endpoint } = z.object({ endpoint: z.string().url().max(1000) }).parse(req.body);
    await NotificationService.unsubscribe(req.user!.id, endpoint);
    res.json({ message: 'Notificações desativadas neste dispositivo.' });
  } catch (err) {
    next(err);
  }
});

router.post('/test', authenticate, async (req, res, next) => {
  try {
    await NotificationService.sendToUsers([req.user!.id], {
      title: '🔔 Notificações ativas',
      body: 'Vais ser avisado(a) de pedidos, avaliações e eventos da YME.',
      url: '/',
    });
    res.json({ message: 'Notificação de teste enviada.' });
  } catch (err) {
    next(err);
  }
});

export default router;
