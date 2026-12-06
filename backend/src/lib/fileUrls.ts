import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';
import { env } from '../config/env';

/**
 * Os ficheiros carregados (relatórios SAD, faturas, comprovativos, avatares) deixaram de
 * ser públicos. Na base de dados guardamos o caminho "/uploads/<pasta>/<ficheiro>" e,
 * sempre que a API devolve esse caminho a um utilizador autenticado (que já passou pelas
 * verificações de permissão do endpoint), acrescentamos uma assinatura HMAC com validade.
 * O endpoint /uploads só serve o ficheiro se a assinatura for válida e não tiver expirado.
 */

export const UPLOAD_FOLDERS = ['sad', 'receipts', 'proofs', 'avatars'] as const;
export type UploadFolder = (typeof UPLOAD_FOLDERS)[number];

const UPLOAD_PATH_REGEX = /^\/uploads\/(sad|receipts|proofs|avatars)\/[A-Za-z0-9._-]+$/;

const computeSignature = (path: string, exp: number) =>
  crypto.createHmac('sha256', env.FILE_URL_SECRET).update(`${path}:${exp}`).digest('base64url');

export const isUploadPath = (value: string) => UPLOAD_PATH_REGEX.test(value);

export const signFileUrl = (path: string, now: number = Date.now()): string => {
  if (!isUploadPath(path)) return path;
  // Arredondamos a expiração à hora para que o URL seja estável (bom para cache do browser)
  const ttl = env.FILE_URL_TTL_SECONDS;
  const exp = Math.ceil(now / 1000 / 3600) * 3600 + ttl;
  return `${path}?exp=${exp}&sig=${computeSignature(path, exp)}`;
};

export const verifyFileSignature = (
  path: string,
  exp: unknown,
  sig: unknown,
  now: number = Date.now()
): boolean => {
  if (typeof exp !== 'string' || typeof sig !== 'string') return false;
  if (!isUploadPath(path)) return false;
  const expNum = Number(exp);
  if (!Number.isFinite(expNum) || expNum * 1000 < now) return false;
  const expected = Buffer.from(computeSignature(path, expNum));
  const given = Buffer.from(sig);
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);

/** Percorre recursivamente a resposta e assina qualquer string que seja um caminho de upload. */
export const signUploadUrlsDeep = (value: unknown, depth = 0): unknown => {
  if (depth > 12) return value;
  if (typeof value === 'string') return isUploadPath(value) ? signFileUrl(value) : value;
  if (Array.isArray(value)) return value.map((v) => signUploadUrlsDeep(v, depth + 1));
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = signUploadUrlsDeep(v, depth + 1);
    return out;
  }
  return value;
};

/** Middleware que assina automaticamente os URLs de ficheiros em todas as respostas JSON da API. */
export const signUploadUrlsMiddleware = (_req: Request, res: Response, next: NextFunction) => {
  const originalJson = res.json.bind(res);
  res.json = (body: unknown) => originalJson(signUploadUrlsDeep(body));
  next();
};
