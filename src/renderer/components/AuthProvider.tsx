import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { AuthSession, AuthStatus, SignInPayload, SignUpPayload } from "../../shared/auth";

interface AuthContextValue {
  session: AuthSession | null;
  status: AuthStatus | null;
  loading: boolean;
  signIn: (payload: SignInPayload) => Promise<{ ok: boolean; error?: string }>;
  signUp: (payload: SignUpPayload) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const [nextSession, nextStatus] = await Promise.all([
        window.iris.auth.getSession().catch(() => null),
        window.iris.auth.status().catch(() => null)
      ]);
      setSession(nextSession);
      setStatus(nextStatus);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const signIn = useCallback(async (payload: SignInPayload) => {
    const result = await window.iris.auth.signIn(payload);
    if (result.ok) {
      setSession(result.session);
      return { ok: true };
    }
    return { ok: false, error: result.error };
  }, []);

  const signUp = useCallback(async (payload: SignUpPayload) => {
    const result = await window.iris.auth.signUp(payload);
    if (result.ok) {
      setSession(result.session);
      return { ok: true };
    }
    return { ok: false, error: result.error };
  }, []);

  const signOut = useCallback(async () => {
    await window.iris.auth.signOut().catch(() => undefined);
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider value={{ session, status, loading, signIn, signUp, signOut, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
