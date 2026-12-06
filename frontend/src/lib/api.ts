import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || '/api';

/**
 * O access token (15 min) fica APENAS em memória — nunca em localStorage, onde qualquer
 * script injetado (XSS) o poderia ler. A sessão é mantida pelo cookie httpOnly de refresh,
 * que o JavaScript não consegue ler; ao abrir a app chamamos /auth/refresh para obter um token novo.
 */
let accessToken: string | null = null;
export const setAccessToken = (token: string | null) => {
  accessToken = token;
};
export const getAccessToken = () => accessToken;

// Limpeza de dados antigos guardados por versões anteriores da app
try {
  localStorage.removeItem('yme_access_token');
  localStorage.removeItem('yme_user');
} catch {
  /* modo privado */
}

const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  if (accessToken && config.headers) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

export const PUBLIC_PATHS = ['/login', '/recuperar-password', '/definir-password', '/privacidade'];

type SessionListener = (data: { accessToken: string; user: unknown } | null) => void;
const sessionListeners = new Set<SessionListener>();
export const onSessionChange = (fn: SessionListener) => {
  sessionListeners.add(fn);
  return () => sessionListeners.delete(fn);
};

let refreshPromise: Promise<string | null> | null = null;

/** Pede um novo access token usando o cookie de refresh. Pedidos simultâneos partilham a mesma chamada. */
export const refreshSession = (): Promise<string | null> => {
  if (!refreshPromise) {
    refreshPromise = axios
      .post(`${API_BASE}/auth/refresh`, {}, { withCredentials: true })
      .then(({ data }) => {
        setAccessToken(data.accessToken);
        sessionListeners.forEach((fn) => fn({ accessToken: data.accessToken, user: data.user }));
        return data.accessToken as string;
      })
      .catch(() => {
        setAccessToken(null);
        sessionListeners.forEach((fn) => fn(null));
        return null;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
};

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<any>) => {
    const original = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
    const url = original?.url || '';
    const isAuthCall = /\/auth\/(login|refresh|forgot-password|password-token)/.test(url);

    if (error.response?.status === 401 && original && !original._retry && !isAuthCall) {
      original._retry = true;
      const token = await refreshSession();
      if (token) {
        original.headers.Authorization = `Bearer ${token}`;
        return api(original);
      }
      if (!PUBLIC_PATHS.some((p) => window.location.pathname.startsWith(p))) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

/** Mensagem de erro amigável a partir de uma resposta da API. */
export const apiErrorMessage = (err: unknown, fallback = 'Ocorreu um erro. Tenta novamente.') => {
  const e = err as AxiosError<any>;
  if (!e?.response) return 'Sem ligação à internet ou servidor indisponível.';
  return e.response.data?.error?.message || fallback;
};

export default api;
