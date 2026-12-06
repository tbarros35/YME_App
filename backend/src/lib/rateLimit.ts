import rateLimit, { Options } from 'express-rate-limit';

/**
 * O IP real do cliente chega em req.ip: o nginx só aceita o cabeçalho CF-Connecting-IP
 * quando o pedido vem de um IP do Cloudflare (módulo real_ip) e passa-o em X-Forwarded-For.
 * O Express confia apenas no proxy da rede Docker interna (ver "trust proxy" em app.ts),
 * por isso um atacante não consegue falsificar o IP enviando cabeçalhos.
 */
export const createLimiter = (windowMinutes: number, max: number, message: string, extra: Partial<Options> = {}) =>
  rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: 'TOO_MANY_REQUESTS', message } },
    ...extra,
  });
