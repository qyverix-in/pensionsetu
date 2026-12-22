import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, setSessionToken } from '@/lib/api';
import i18n, { setAppLanguage } from '@/i18n';
import { putSnapshot, setOwner, wipeAll, outboxAll } from '@/lib/secureStore';
import { refreshOutboxState } from '@/lib/outbox';

/** Tie this device's offline copies to the person now signed in (another person's are wiped). */
async function claimOfflineStore(user: User) {
  try {
    await setOwner(user.id);
    await putSnapshot('/auth/me', { user });
    await refreshOutboxState();
  } catch {
    // Offline storage unavailable (private mode, old browser): the app still works online.
  }
}
import type { User, AppLang } from '@/types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  refreshUser: () => Promise<User | null>;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: { name: string; email: string; mobile: string; password: string; password_confirmation: string; preferred_language: AppLang }) => Promise<User>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async () => {
    try {
      const res = await api.get<{ user: User }>('/auth/me');
      setUser(res.user);
      void claimOfflineStore(res.user);
      return res.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const ensureCsrf = async () => {
    try {
      await fetch('/sanctum/csrf-cookie', { credentials: 'include' });
    } catch {
      // ignore if offline
    }
  };

  const login = async (email: string, password: string) => {
    await ensureCsrf();
    const res = await api.post<{ user: User; token?: string }>('/auth/login', { email, password });
    setSessionToken(null);
    await claimOfflineStore(res.user);
    setUser(res.user);
    if (res.user.preferred_language) setAppLanguage(res.user.preferred_language);
    return res.user;
  };

  const register = async (payload: {
    name: string;
    email: string;
    mobile: string;
    password: string;
    password_confirmation: string;
    preferred_language: AppLang;
  }) => {
    await ensureCsrf();
    const res = await api.post<{ user: User; token?: string }>('/auth/register', payload);
    setSessionToken(null);
    await claimOfflineStore(res.user);
    setUser(res.user);
    return res.user;
  };

  /** Signing out removes this person's data from the device; warn if changes are still unsent. */
  const confirmDiscardUnsent = async (): Promise<boolean> => {
    const waiting = await outboxAll().catch(() => []);
    if (!waiting.length) return true;
    return window.confirm(i18n.t('offline.logoutWarning', { count: waiting.length }));
  };

  const finishLogout = async () => {
    setSessionToken(null);
    setUser(null);
    await wipeAll().catch(() => undefined);
    await refreshOutboxState();
  };

  const logout = async () => {
    if (!(await confirmDiscardUnsent())) return;
    try {
      await api.post('/auth/logout');
    } finally {
      await finishLogout();
    }
  };

  const logoutAll = async () => {
    if (!(await confirmDiscardUnsent())) return;
    try {
      await api.post('/auth/logout-all');
    } finally {
      await finishLogout();
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        refreshUser,
        login,
        register,
        logout,
        logoutAll,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
