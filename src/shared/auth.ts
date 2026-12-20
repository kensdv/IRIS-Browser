export interface AuthUser {
  id: string;
  email: string;
  name: string;
  workspace: string;
  role: "owner" | "admin" | "member";
  plan: "trial" | "starter" | "pro" | "team";
  createdAt: number;
  lastLoginAt?: number;
  backend?: "mongodb" | "local";
}

export interface AuthSession {
  token: string;
  user: AuthUser;
  expiresAt: number;
  backend: "mongodb" | "local";
}

export interface AuthStatus {
  backend: "mongodb" | "local";
  mongoConfigured: boolean;
  database?: string;
  message?: string;
}

export interface SignUpPayload {
  email: string;
  password: string;
  name: string;
  workspace?: string;
}

export interface SignInPayload {
  email: string;
  password: string;
}

export type AuthResult =
  | { ok: true; session: AuthSession }
  | { ok: false; error: string };
