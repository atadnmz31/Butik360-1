import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { AuthStatus } from '../types/butikos';

interface AuthContextValue extends AuthStatus {
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  setupFirstRun: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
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
        email?: string;
        setupRequired?: boolean;
        envMissing?: boolean;
      };
      setStatus({
        loading: false,
        authenticated: Boolean(json.authenticated),
        email: json.email,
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

  const login = useCallback(async (email: string, password: string) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ButikOS',
        },
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json()) as {
        authenticated?: boolean;
        email?: string;
        error?: string;
      };
      if (!res.ok || !json.authenticated) {
        return {
          ok: false,
          error: json.error || 'Giriş başarısız. Lütfen bilgilerinizi kontrol edin.',
        };
      }
      setStatus({
        loading: false,
        authenticated: true,
        email: json.email,
        setupRequired: false,
        envMissing: false,
      });
      return { ok: true };
    } catch {
      return { ok: false, error: 'Sunucuya bağlanılamadı. Lütfen tekrar deneyin.' };
    }
  }, []);

  const setupFirstRun = useCallback(async (email: string, password: string) => {
    try {
      const res = await fetch('/api/auth/setup', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'ButikOS',
        },
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json()) as {
        authenticated?: boolean;
        email?: string;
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
        email: json.email,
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
          'X-Requested-With': 'ButikOS',
        },
      });
    } catch {
      // clear client state regardless
    }
    setStatus((prev) => ({
      ...prev,
      loading: false,
      authenticated: false,
      email: undefined,
    }));
  }, []);

  return (
    <AuthContext.Provider
      value={{
        ...status,
        login,
        setupFirstRun,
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
