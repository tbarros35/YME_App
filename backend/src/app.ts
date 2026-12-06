import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env';
import apiRoutes from './routes';
import filesRoutes from './routes/files.routes';
import { errorHandler } from './middlewares/error';
import { signUploadUrlsMiddleware } from './lib/fileUrls';
import { createLimiter } from './lib/rateLimit';
import { httpError } from './lib/errors';

const app = express();

/**
 * Só confiamos no X-Forwarded-For vindo do nginx (rede Docker interna / localhost).
 * O nginx, por sua vez, só aceita o IP do Cloudflare (CF-Connecting-IP) quando o pedido
 * chega de um IP do Cloudflare. Antes era "trust proxy: true", o que permitia falsificar o IP.
 */
app.set('trust proxy', 'loopback, linklocal, uniquelocal');
app.disable('x-powered-by');

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'same-origin' },
    contentSecurityPolicy: env.isProduction ? undefined : false,
    hsts: env.isProduction ? { maxAge: 31536000, includeSubDomains: true } : false,
  })
);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true); // pedidos same-origin / servidor-a-servidor
      const isAllowed =
        env.CORS_ORIGIN.includes(origin) ||
        (!env.isProduction && (origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1')));
      return callback(isAllowed ? null : httpError(403, 'CORS_FORBIDDEN', 'Origem não permitida.'), isAllowed);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use(cookieParser());

// Ficheiros carregados: apenas com URL assinado (ver lib/fileUrls.ts)
app.use('/uploads', createLimiter(15, 2000, 'Demasiados pedidos.'), filesRoutes);

app.get(['/health', '/api/health'], (_req, res) => {
  res.status(200).json({ status: 'healthy', timestamp: new Date().toISOString() });
});

const apiLimiter = createLimiter(
  15,
  3000,
  'Demasiados pedidos a partir deste endereço IP. Tenta novamente dentro de alguns minutos.'
);

app.use('/api', apiLimiter, signUploadUrlsMiddleware, apiRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'O recurso solicitado não foi encontrado.' } });
});

app.use(errorHandler);

export default app;
