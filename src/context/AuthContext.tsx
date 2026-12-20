import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AuthStatus, MemberSubscription, UserRole } from '../types/butikos';

interface RegisterInput {
  businessName?: string;
  fullName: string;
  phone: string;
  username: string;
  password: string;
  city?: string;
  instagramHandle?: string;
}

interface AuthContextValue extends AuthStatus {
  login: (
    username: string,
    password: string
  ) => Promise<{ ok: boolean; role?: UserRole; error?: string }>;
  register: (
    input: RegisterInput
  ) => Promise<{ ok: boolean; role?: UserRole; error?: string }>;
  setupFirstRun: (
    username: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  setSubscription: (subscription: MemberSubscription) => void;
  logout: () => Promise<void>;
  refreshStatus: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>({
    loading: true,
    authenticated: false,
    setupRequired: false,
    envMissing: false,
  });

  const refreshStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) {
        setStatus({
          loading: false,
          authenticated: false,
          setupRequired: false,
          envMissing: false,
        });
        return;
      }
      const json = (await res.json()) as {
        authenticated?: boolean;
        role?: UserRole;
        username?: string;
        businessName?: string;
        fullName?: string;
        phone?: string;
        city?: string;
        instagramHandle?: string;
        subscription?: MemberSubscription;
        setupRequired?: boolean;
        envMissing?: boolean;
      };
      setStatus({
        loading: false,
        authenticated: Boolean(json.authenticated),
        role: json.role,
        username: json.username,
        businessName: json.businessName,
        fullName: json.fullName,
        phone: json.phone,
        city: json.city,
        instagramHandle: json.instagramHandle,
        subscription: json.subscription,
        setupRequired: Boolean(json.setupRequired),
        envMissing: Boolean(json.envMissing),
      });
    } catch {
      setStatus({
        loading: false,
        authenticated: false,
        setupRequired: false,
        envMissing: false,
      });
    }
  }, []);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const login = useCallback(async (username: string, password: string) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Butik360',
        },
        body: JSON.stringify({ username, password }),
      });
      const json = (await res.json()) as {
        authenticated?: boolean;
        role?: UserRole;
        username?: string;
        businessName?: string;
        fullName?: string;
        phone?: string;
        city?: string;
        instagramHandle?: string;
        subscription?: MemberSubscription;
        error?: string;
      };
      if (!res.ok || !json.authenticated || !json.role) {
        return {
          ok: false,
          error: json.error || 'Giriş başarısız. Lütfen bilgilerinizi kontrol edin.',
        };
      }
      setStatus((prev) => ({
        ...prev,
        loading: false,
        authenticated: true,
        role: json.role,
        username: json.username,
        businessName: json.businessName,
        fullName: json.fullName,
        phone: json.phone,
        city: json.city,
        instagramHandle: json.instagramHandle,
        subscription: json.subscription,
        setupRequired: json.role === 'admin' ? false : prev.setupRequired,
        envMissing: json.role === 'admin' ? false : prev.envMissing,
      }));
      return { ok: true, role: json.role };
    } catch {
      return { ok: false, error: 'Sunucuya bağlanılamadı. Lütfen tekrar deneyin.' };
    }
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Butik360',
        },
        body: JSON.stringify(input),
      });
      const json = (await res.json()) as {
        authenticated?: boolean;
        role?: UserRole;
        username?: string;
        businessName?: string;
        fullName?: string;
        phone?: string;
        city?: string;
        instagramHandle?: string;
        subscription?: MemberSubscription;
        error?: string;
      };
      if (!res.ok || !json.authenticated) {
        return {
          ok: false,
          error: json.error || 'Üyelik oluşturulamadı.',
        };
      }
      setStatus((prev) => ({
        ...prev,
        loading: false,
        authenticated: true,
        role: 'customer',
        username: json.username,
        businessName: json.businessName,
        fullName: json.fullName,
        phone: json.phone,
        city: json.city,
        instagramHandle: json.instagramHandle,
        subscription: json.subscription,
      }));
      return { ok: true, role: 'customer' as UserRole };
    } catch {
      return { ok: false, error: 'Sunucuya bağlanılamadı. Lütfen tekrar deneyin.' };
    }
  }, []);

  const setupFirstRun = useCallback(async (username: string, password: string) => {
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'Butik360',
        },
        body: JSON.stringify({ username, password }),
      });
      const json = (await res.json()) as {
        authenticated?: boolean;
        role?: UserRole;
        username?: string;
        fullName?: string;
        error?: string;
      };
      if (!res.ok || !json.authenticated) {
        return {
          ok: false,
          error: json.error || 'İlk kurulum tamamlanamadı.',
        };
      }
      setStatus({
        loading: false,
        authenticated: true,
        role: 'admin',
        username: json.username,
        fullName: json.fullName,
        setupRequired: false,
        envMissing: false,
      });
      return { ok: true };
    } catch {
      return { ok: false, error: 'Sunucuya bağlanılamadı.' };
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'Butik360',
        },
      });
    } catch {
      // clear client state regardless
    }
    setStatus((prev) => ({
      ...prev,
      loading: false,
      authenticated: false,
      role: undefined,
      username: undefined,
      businessName: undefined,
      fullName: undefined,
      phone: undefined,
      city: undefined,
      instagramHandle: undefined,
      subscription: undefined,
    }));
  }, []);

  const setSubscription = useCallback((subscription: MemberSubscription) => {
    setStatus((prev) => ({ ...prev, subscription }));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        ...status,
        login,
        register,
        setupFirstRun,
        setSubscription,
        logout,
        refreshStatus,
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
