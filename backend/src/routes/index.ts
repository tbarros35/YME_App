import { Router } from 'express';
import authRoutes from './auth.routes';
import sadRoutes from './sad.routes';
import walletRoutes from './wallet.routes';
import timelineRoutes from './timeline.routes';
import calendarRoutes from './calendar.routes';
import userRoutes from './user.routes';
import supportRoutes from './support.routes';
import taskgroupRoutes from './taskgroup.routes';
import pushRoutes from './push.routes';
import { UserController } from '../controllers/user.controller';
import { authenticate } from '../middlewares/auth';

const router = Router();

// As respostas da API contêm dados pessoais: nunca devem ficar em cache (browser, service worker, proxies)
router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

router.get('/dashboard/summary', authenticate, UserController.getDashboardSummary);
router.use('/auth', authRoutes);
router.use('/sad', sadRoutes);
router.use('/wallet', walletRoutes);
router.use('/timeline', timelineRoutes);
router.use('/calendar', calendarRoutes);
router.use('/users', userRoutes);
router.use('/support', supportRoutes);
router.use('/taskgroups', taskgroupRoutes);
router.use('/push', pushRoutes);

export default router;
