import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import { httpError } from './errors';

export const BCRYPT_ROUNDS = 12;

const COMMON_PASSWORDS = new Set([
  '1234567890',
  '12345678910',
  'password123',
  'password1234',
  'qwertyuiop',
  'palavrapasse',
  'yme2026yme2026',
  'abcdefghij',
  '0123456789',
  'iloveyou123',
]);

/** Devolve uma mensagem de erro ou null se a palavra-passe for aceitável. */
export const validatePasswordStrength = (password: string, email?: string): string | null => {
  if (typeof password !== 'string' || password.length < env.PASSWORD_MIN_LENGTH) {
    return `A palavra-passe deve ter pelo menos ${env.PASSWORD_MIN_LENGTH} caracteres.`;
  }
  if (password.length > 128) return 'A palavra-passe não pode ter mais de 128 caracteres.';
  const lower = password.toLowerCase();
  if (COMMON_PASSWORDS.has(lower) || /^(.)\1+$/.test(password)) {
    return 'Essa palavra-passe é demasiado comum. Escolhe outra.';
  }
  const local = email?.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && lower.includes(local)) {
    return 'A palavra-passe não pode conter o teu email.';
  }
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  if (classes < 2) {
    return 'Usa pelo menos dois tipos de caracteres (minúsculas, maiúsculas, números ou símbolos).';
  }
  return null;
};

export const assertPasswordStrength = (password: string, email?: string) => {
  const problem = validatePasswordStrength(password, email);
  if (problem) throw httpError(400, 'WEAK_PASSWORD', problem);
};

export const hashPassword = (password: string) => bcrypt.hash(password, BCRYPT_ROUNDS);

// Hash "falso" para que o tempo de resposta seja igual quando o email não existe
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);
export const verifyPassword = (password: string, hash: string | null | undefined) =>
  bcrypt.compare(password, hash || DUMMY_HASH);
