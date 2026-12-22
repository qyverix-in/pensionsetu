import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api, setSessionToken } from '@/lib/api';
import { setAppLanguage } from '@/i18n';
import type { User, UserRole, AppLang } from '@/types';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  demoModeEnabled: boolean;
  refreshUser: () => Promise<User | null>;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: { name: string; email: string; mobile: string; password: string; password_confirmation: string; preferred_language: AppLang }) => Promise<User>;
  demoLogin: (role: UserRole) => Promise<User>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<User | null>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [demoModeEnabled, setDemoModeEnabled] = useState(false);

  const refreshUser = useCallback(async () => {
    try {
      const cfg = await api.get<{ demo_mode_enabled: boolean }>('/public/config');
      setDemoModeEnabled(Boolean(cfg.demo_mode_enabled));
    } catch {
      // keep default false if offline
    }
    try {
      const res = await api.get<{ user: User }>('/auth/me');
      setUser(res.user);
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
    setUser(res.user);
    return res.user;
  };

  const demoLogin = async (role: UserRole) => {
    await ensureCsrf();
    const res = await api.post<{ user: User; token?: string }>('/demo/session', { role });
    setSessionToken(null);
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setSessionToken(null);
      setUser(null);
    }
  };

  const logoutAll = async () => {
    try {
      await api.post('/auth/logout-all');
    } finally {
      setSessionToken(null);
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        demoModeEnabled,
        refreshUser,
        login,
        register,
        demoLogin,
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
