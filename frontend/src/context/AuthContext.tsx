import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import api, { setAccessToken, refreshSession, onSessionChange } from '@/lib/api';
import { User, CalendarCategory } from '@/types';
import { unsubscribeOnLogout } from '@/lib/push';

interface SessionResponse {
  user: User;
  accessToken: string;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, passwordPlain: string) => Promise<void>;
  logout: () => Promise<void>;
  logoutAllDevices: () => Promise<void>;
  changeFirstPassword: (newPassword: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<string>;
  applySession: (session: SessionResponse) => void;
  updateUserAvatar: (avatarUrl: string) => void;
  isAdmin: boolean;
  isDirector: boolean;
  canManageSAD: boolean;
  canManageWallet: boolean;
  canReviewWalletRequests: boolean;
  canManageUsers: boolean;
  canManageTimeline: boolean;
  canCreateEvents: boolean;
  allowedEventCategories: CalendarCategory[];
  canAccessSupport: boolean;
  canAccessBackoffice: boolean;
  refreshUserData: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const applySession = useCallback((session: SessionResponse) => {
    setAccessToken(session.accessToken);
    setUser(session.user);
  }, []);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    setUser(null);
    queryClient.clear();
  }, [queryClient]);

  // Ao abrir a app, recupera a sessão a partir do cookie httpOnly (se existir)
  useEffect(() => {
    const off = onSessionChange((data) => {
      if (data) setUser(data.user as User);
      else setUser(null);
    });
    refreshSession().finally(() => setIsLoading(false));
    return () => {
      off();
    };
  }, []);

  // Renova o access token antes de expirar (15 min) enquanto a app está aberta
  useEffect(() => {
    if (!user) return;
    const id = window.setInterval(() => refreshSession(), 12 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [user?.id]);

  const refreshUserData = async () => {
    const response = await api.get('/auth/me');
    setUser(response.data.user);
  };

  const login = async (email: string, passwordPlain: string) => {
    const { data } = await api.post<SessionResponse>('/auth/login', { email, password: passwordPlain });
    queryClient.clear();
    applySession(data);
  };

  const logout = async () => {
    await unsubscribeOnLogout();
    try {
      await api.post('/auth/logout');
    } catch {
      /* offline: a sessão local é limpa na mesma */
    } finally {
      clearSession();
      window.location.href = '/login';
    }
  };

  const logoutAllDevices = async () => {
    await unsubscribeOnLogout();
    await api.post('/auth/logout-all');
    clearSession();
    window.location.href = '/login';
  };

  const changeFirstPassword = async (newPassword: string) => {
    const { data } = await api.post<SessionResponse>('/auth/change-first-password', { newPassword });
    applySession(data);
    queryClient.invalidateQueries();
  };

  const changePassword = async (currentPassword: string, newPassword: string) => {
    const { data } = await api.post<SessionResponse & { message: string }>('/auth/change-password', {
      currentPassword,
      newPassword,
    });
    applySession(data);
    return data.message;
  };

  const updateUserAvatar = (avatarUrl: string) => {
    setUser((prev) => (prev ? { ...prev, avatarUrl } : prev));
  };

  const isAdmin = user?.role === 'ADMIN';
  const isDirector = user?.role === 'DIRECTOR';
  const canManageUsers = isAdmin;
  const canManageTimeline = isAdmin;
  const isHumanResources = user?.department?.name === 'Human Resources';
  const canManageSAD = isAdmin || isHumanResources;
  const isLegalAndFinance = user?.department?.name === 'Legal & Finance';
  const isLegalHeadOrManager = isLegalAndFinance && (user?.position === 'Head' || user?.position === 'Manager');
  const canManageWallet = isAdmin || isLegalHeadOrManager;
  const canReviewWalletRequests = isAdmin || isLegalAndFinance;

  const allowedEventCategories = useMemo<CalendarCategory[]>(() => {
    if (!user) return [];
    if (isAdmin) {
      return ['GENERAL_ASSEMBLY', 'GENERAL_MEETING', 'FORMATION', 'HR_ACTIVITY', 'CSR_ACTIVITY', 'OPEN_DAY', 'OTHER'];
    }
    const categories: CalendarCategory[] = [];
    if (isHumanResources) categories.push('HR_ACTIVITY');
    if (user.taskgroups?.some((tg) => tg.toUpperCase() === 'CSR')) categories.push('CSR_ACTIVITY');
    if (user.taskgroups?.some((tg) => tg.toUpperCase() === 'PARTNERSHIPS')) categories.push('OPEN_DAY');
    return categories;
  }, [user, isAdmin, isHumanResources]);

  const canCreateEvents = allowedEventCategories.length > 0;
  const canAccessSupport = isAdmin || isHumanResources || isLegalHeadOrManager;
  const canAccessBackoffice =
    isAdmin || canManageSAD || canManageWallet || canReviewWalletRequests || canManageTimeline || canCreateEvents || canAccessSupport;

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        logout,
        logoutAllDevices,
        changeFirstPassword,
        changePassword,
        applySession,
        updateUserAvatar,
        isAdmin,
        isDirector,
        canManageSAD,
        canManageWallet,
        canReviewWalletRequests,
        canManageUsers,
        canManageTimeline,
        canCreateEvents,
        allowedEventCategories,
        canAccessSupport,
        canAccessBackoffice,
        refreshUserData,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
};
