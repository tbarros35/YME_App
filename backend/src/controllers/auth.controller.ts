import { Request, Response, NextFunction, CookieOptions } from 'express';
import { z } from 'zod';
import { AuthService } from '../services/auth.service';
import { env } from '../config/env';

const loginSchema = z.object({
  email: z.string().trim().email('Email inválido'),
  password: z.string().min(1, 'Indica a palavra-passe').max(128),
});
const emailSchema = z.object({ email: z.string().trim().email('Email inválido') });
const tokenSchema = z.object({ token: z.string().min(20).max(200) });
const completeTokenSchema = tokenSchema.extend({ password: z.string().max(128) });
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().max(128),
});

const REFRESH_COOKIE = 'refreshToken';
// O cookie de refresh só é enviado para os endpoints de autenticação
const refreshCookieOptions: CookieOptions = {
  httpOnly: true,
  secure: env.isProduction,
  sameSite: 'strict',
  path: '/api/auth',
  maxAge: env.REFRESH_TTL_DAYS * 24 * 60 * 60 * 1000,
};

const setRefreshCookie = (res: Response, token: string) => {
  // Remove o cookie antigo (versões anteriores usavam path "/")
  res.clearCookie(REFRESH_COOKIE, { path: '/' });
  res.cookie(REFRESH_COOKIE, token, refreshCookieOptions);
};

const clearRefreshCookie = (res: Response) => {
  res.clearCookie(REFRESH_COOKIE, { ...refreshCookieOptions, maxAge: undefined });
  res.clearCookie(REFRESH_COOKIE, { path: '/' });
};

/** Envia a sessão ao cliente: refresh token só em cookie httpOnly, access token no corpo (guardado em memória). */
const sendSession = (
  res: Response,
  result: { user: unknown; accessToken: string; refreshToken: string; message?: string },
  status = 200
) => {
  setRefreshCookie(res, result.refreshToken);
  res.status(status).json({
    ...(result.message ? { message: result.message } : {}),
    user: result.user,
    accessToken: result.accessToken,
  });
};

export class AuthController {
  static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email, password } = loginSchema.parse(req.body);
      sendSession(res, await AuthService.login(email, password, req.ip));
    } catch (error) {
      next(error);
    }
  }

  static async refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const refreshToken = req.cookies?.[REFRESH_COOKIE];
      if (!refreshToken) {
        res.status(401).json({ error: { code: 'NO_REFRESH_TOKEN', message: 'Sessão não iniciada' } });
        return;
      }
      sendSession(res, await AuthService.refresh(refreshToken));
    } catch (error) {
      clearRefreshCookie(res);
      next(error);
    }
  }

  static async logout(_req: Request, res: Response): Promise<void> {
    clearRefreshCookie(res);
    res.status(200).json({ message: 'Sessão terminada' });
  }

  static async logoutAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await AuthService.revokeAllSessions(req.user!.id);
      clearRefreshCookie(res);
      res.status(200).json({ message: 'Sessão terminada em todos os dispositivos' });
    } catch (error) {
      next(error);
    }
  }

  static async getMe(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      res.status(200).json({ user: await AuthService.getMe(req.user!.id) });
    } catch (error) {
      next(error);
    }
  }

  static async changeFirstPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const newPassword = z.string().max(128).parse(req.body?.newPassword ?? '');
      sendSession(res, await AuthService.changeFirstPassword(req.user!.id, newPassword));
    } catch (error) {
      next(error);
    }
  }

  static async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
      sendSession(res, await AuthService.changePassword(req.user!.id, currentPassword, newPassword));
    } catch (error) {
      next(error);
    }
  }

  static async forgotPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { email } = emailSchema.parse(req.body);
      res.status(200).json(await AuthService.requestPasswordReset(email, req.ip));
    } catch (error) {
      next(error);
    }
  }

  static async describeToken(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { token } = tokenSchema.parse(req.body);
      res.status(200).json(await AuthService.describePasswordToken(token));
    } catch (error) {
      next(error);
    }
  }

  static async completeToken(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { token, password } = completeTokenSchema.parse(req.body);
      sendSession(res, await AuthService.completePasswordToken(token, password, req.ip));
    } catch (error) {
      next(error);
    }
  }
}
