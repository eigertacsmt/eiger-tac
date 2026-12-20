import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

interface AdminStatusResponse {
  configured: boolean;
  envOverride: boolean;
  authenticated: boolean;
}

interface AuthActionResult {
  ok: boolean;
  error?: string;
}

interface AuthContextValue {
  isAdmin: boolean;
  configured: boolean;
  envOverride: boolean;
  loading: boolean;
  refreshStatus: () => Promise<void>;
  setupAdmin: (password: string) => Promise<AuthActionResult>;
  login: (password: string) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<AuthActionResult>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Held strictly in React memory — never written to localStorage or sessionStorage.
  const [token, setToken] = useState<string | null>(null);
  const [configured, setConfigured] = useState(false);
  const [envOverride, setEnvOverride] = useState(false);
  const [loading, setLoading] = useState(true);

  const isAdmin = token !== null;

  const refreshStatus = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/admin/status', { headers });
      if (!res.ok) {
        setLoading(false);
        return;
      }
      const data = (await res.json()) as AdminStatusResponse;
      setConfigured(Boolean(data.configured));
      setEnvOverride(Boolean(data.envOverride));
      if (token && !data.authenticated) {
        setToken(null);
      }
    } catch {
      // Keep current state if server is temporarily unreachable
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void refreshStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setupAdmin = useCallback(async (password: string): Promise<AuthActionResult> => {
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as {
        token?: string;
        configured?: boolean;
        envOverride?: boolean;
        error?: string;
      };
      if (!res.ok || !data.token) {
        return { ok: false, error: data.error || 'Could not set up admin password.' };
      }
      setToken(data.token);
      setConfigured(true);
      setEnvOverride(Boolean(data.envOverride));
      return { ok: true };
    } catch {
      return { ok: false, error: 'Unable to reach server. Try again.' };
    }
  }, []);

  const login = useCallback(async (password: string): Promise<AuthActionResult> => {
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as {
        token?: string;
        configured?: boolean;
        envOverride?: boolean;
        error?: string;
      };
      if (!res.ok || !data.token) {
        return { ok: false, error: data.error || 'Sign-in failed.' };
      }
      setToken(data.token);
      setConfigured(true);
      setEnvOverride(Boolean(data.envOverride));
      return { ok: true };
    } catch {
      return { ok: false, error: 'Unable to reach server. Try again.' };
    }
  }, []);

  const logout = useCallback(async () => {
    const current = token;
    setToken(null);
    if (current) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${current}` },
        });
      } catch {
        // Session cleared locally in memory regardless
      }
    }
  }, [token]);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<AuthActionResult> => {
      if (!token) {
        return { ok: false, error: 'Admin sign-in required.' };
      }
      try {
        const res = await fetch('/api/admin/change-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ currentPassword, newPassword }),
        });
        const data = (await res.json()) as { token?: string; error?: string };
        if (!res.ok || !data.token) {
          return { ok: false, error: data.error || 'Could not update password.' };
        }
        setToken(data.token);
        return { ok: true };
      } catch {
        return { ok: false, error: 'Unable to reach server. Try again.' };
      }
    },
    [token]
  );

  return (
    <AuthContext.Provider
      value={{
        isAdmin,
        configured,
        envOverride,
        loading,
        refreshStatus,
        setupAdmin,
        login,
        logout,
        changePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
