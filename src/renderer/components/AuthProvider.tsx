import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { AuthSession, AuthStatus, LicenseSignInPayload, SignInPayload, SignUpPayload } from "../../shared/auth";

interface AuthContextValue {
  session: AuthSession | null;
  status: AuthStatus | null;
  loading: boolean;
  notice: string | null;
  clearNotice: () => void;
  signIn: (payload: SignInPayload) => Promise<{ ok: boolean; error?: string; requires2fa?: boolean }>;
  signInLicense: (payload: LicenseSignInPayload) => Promise<{ ok: boolean; error?: string; requires2fa?: boolean }>;
  signUp: (payload: SignUpPayload) => Promise<{ ok: boolean; error?: string }>;
  signOut: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(() => {
    try {
      return localStorage.getItem("iris.auth.notice");
    } catch {
      return null;
    }
  });

  const setPersistedNotice = useCallback((message: string | null) => {
    setNotice(message);
    try {
      if (message) localStorage.setItem("iris.auth.notice", message);
      else localStorage.removeItem("iris.auth.notice");
    } catch {
      // Best effort.
    }
  }, []);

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

  // Heartbeat keeps the active-device session alive and enforces license
  // revocation / single-instance rules from other devices.
  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    const beat = async () => {
      try {
        const result = await window.iris.auth.heartbeat();
        if (!cancelled && result && result.valid === false) {
          setPersistedNotice(result.reason || "Session ended. Sign in again.");
          setSession(null);
        }
      } catch {
        // Main process may be busy; retry on next tick.
      }
    };
    void beat();
    const interval = window.setInterval(beat, 25_000);
    const onFocus = () => void beat();
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [session, setPersistedNotice]);

  const signIn = useCallback(async (payload: SignInPayload) => {
    const result = await window.iris.auth.signIn(payload);
    if (result.ok) {
      setPersistedNotice(null);
      setSession(result.session);
      return { ok: true };
    }
    return { ok: false, error: result.error, requires2fa: result.requires2fa };
  }, [setPersistedNotice]);

  const signInLicense = useCallback(async (payload: LicenseSignInPayload) => {
    const result = await window.iris.auth.signInLicense(payload);
    if (result.ok) {
      setPersistedNotice(null);
      setSession(result.session);
      return { ok: true };
    }
    return { ok: false, error: result.error, requires2fa: result.requires2fa };
  }, [setPersistedNotice]);

  const signUp = useCallback(async (payload: SignUpPayload) => {
    const result = await window.iris.auth.signUp(payload);
    if (result.ok) {
      setPersistedNotice(null);
      setSession(result.session);
      return { ok: true };
    }
    return { ok: false, error: result.error };
  }, [setPersistedNotice]);

  const signOut = useCallback(async () => {
    await window.iris.auth.signOut().catch(() => undefined);
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        status,
        loading,
        notice,
        clearNotice: () => setPersistedNotice(null),
        signIn,
        signInLicense,
        signUp,
        signOut,
        refresh
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
