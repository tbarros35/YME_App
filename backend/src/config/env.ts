import dotenv from 'dotenv';
import crypto from 'crypto';
dotenv.config();

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProduction = NODE_ENV === 'production';

const parseCorsOrigins = (raw?: string): string[] => {
  if (!raw) {
    return ['http://localhost:5173', 'http://localhost:3000', 'http://localhost:80', 'http://localhost'];
  }
  return raw
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
};

/**
 * Em produção, os segredos são obrigatórios: o servidor recusa arrancar sem eles
 * (antes apenas mostrava um aviso e usava segredos conhecidos publicamente).
 */
// Valores que estiveram publicados no repositório (exemplos/defaults antigos): nunca aceites em produção.
const PUBLICLY_KNOWN_SECRETS = new Set([
  'super_secret_jwt_access_token_key_yme_2026',
  'super_secret_jwt_refresh_token_key_yme_2026',
  'substitui_por_chave_jwt_aleatoria_minimo_32_chars_123456789',
  'substitui_por_chave_refresh_aleatoria_minimo_32_chars_987654321',
  'dev_only_jwt_access_secret_change_me_0000000000',
  'dev_only_jwt_refresh_secret_change_me_000000000',
]);

const requireSecret = (name: string, devFallback: string): string => {
  const value = process.env[name];
  if (isProduction && value && PUBLICLY_KNOWN_SECRETS.has(value)) {
    throw new Error(`[env] ${name} usa um valor de exemplo que é público. Gera um novo com: openssl rand -hex 32`);
  }
  if (value && value.length >= 32) return value;
  if (isProduction) {
    throw new Error(
      `[env] ${name} em falta ou com menos de 32 caracteres. Gera um com: openssl rand -hex 32`
    );
  }
  return value || devFallback;
};

const JWT_SECRET = requireSecret('JWT_SECRET', 'dev_only_jwt_access_secret_change_me_0000000000');
const JWT_REFRESH_SECRET = requireSecret(
  'JWT_REFRESH_SECRET',
  'dev_only_jwt_refresh_secret_change_me_000000000'
);

if (isProduction && JWT_SECRET === JWT_REFRESH_SECRET) {
  throw new Error('[env] JWT_SECRET e JWT_REFRESH_SECRET têm de ser diferentes.');
}

// Segredo para assinar URLs de ficheiros. Se não for definido, é derivado do JWT_SECRET.
const FILE_URL_SECRET =
  process.env.FILE_URL_SECRET ||
  crypto.createHmac('sha256', JWT_SECRET).update('yme-file-url-signing').digest('hex');

if (isProduction && !process.env.DATABASE_URL) {
  throw new Error('[env] DATABASE_URL não definida em produção.');
}

export const env = {
  PORT: process.env.PORT ? parseInt(process.env.PORT, 10) : 3001,
  NODE_ENV,
  isProduction,
  isTest: NODE_ENV === 'test',
  DATABASE_URL:
    process.env.DATABASE_URL ||
    'postgresql://yme_user:yme_password_secure@localhost:5432/yme_portal_db?schema=public',
  JWT_SECRET,
  JWT_REFRESH_SECRET,
  JWT_EXPIRES_IN: '15m' as const,
  REFRESH_TTL_DAYS: 7,
  FILE_URL_SECRET,
  FILE_URL_TTL_SECONDS: 2 * 60 * 60, // links para ficheiros válidos durante 2h
  CORS_ORIGIN: parseCorsOrigins(process.env.CORS_ORIGIN),
  APP_URL: (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, ''),
  VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY || '',
  VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY || '',
  VAPID_SUBJECT: process.env.VAPID_SUBJECT || 'mailto:geral@yme.pt',
  PASSWORD_MIN_LENGTH: 10,
  LOGIN_MAX_FAILED_ATTEMPTS: 5,
  LOGIN_LOCK_MINUTES: 15,
};
