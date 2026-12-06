import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { authenticate } from '../middlewares/auth';
import { createLimiter } from '../lib/rateLimit';
import { env } from '../config/env';

const router = Router();

// Por IP (além do bloqueio por conta após 5 tentativas falhadas, ver AuthService.login)
const loginLimiter = createLimiter(
  15,
  env.isProduction ? 30 : 1000,
  'Demasiadas tentativas de início de sessão. Aguarda 15 minutos antes de tentar novamente.',
  { skipSuccessfulRequests: true }
);
const passwordLimiter = createLimiter(
  15,
  env.isProduction ? 10 : 1000,
  'Demasiados pedidos. Aguarda alguns minutos antes de tentar novamente.'
);

router.post('/login', loginLimiter, AuthController.login);
router.post('/refresh', AuthController.refresh);
router.post('/logout', AuthController.logout);
router.post('/logout-all', authenticate, AuthController.logoutAll);
router.get('/me', authenticate, AuthController.getMe);
router.post('/change-first-password', authenticate, AuthController.changeFirstPassword);
router.post('/change-password', authenticate, passwordLimiter, AuthController.changePassword);
router.post('/forgot-password', passwordLimiter, AuthController.forgotPassword);
router.post('/password-token/describe', passwordLimiter, AuthController.describeToken);
router.post('/password-token/complete', passwordLimiter, AuthController.completeToken);

export default router;
