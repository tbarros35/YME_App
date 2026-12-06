// Espelha as regras do backend (backend/src/lib/password.ts) para dar feedback imediato.
export const PASSWORD_MIN_LENGTH = 10;

export const passwordProblem = (password: string, email?: string): string | null => {
  if (password.length < PASSWORD_MIN_LENGTH) return `Pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  const local = email?.split('@')[0]?.toLowerCase();
  if (local && local.length >= 4 && password.toLowerCase().includes(local)) return 'Não pode conter o teu email.';
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  if (classes < 2) return 'Usa pelo menos dois tipos: minúsculas, maiúsculas, números ou símbolos.';
  return null;
};

/** 0–4 para a barra de força */
export const passwordScore = (password: string): number => {
  if (!password) return 0;
  let score = 0;
  if (password.length >= PASSWORD_MIN_LENGTH) score++;
  if (password.length >= 14) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password)) score++;
  return score;
};
