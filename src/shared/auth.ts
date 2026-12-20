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
  licenseKey?: string;
  licenseExpiresAt?: number;
  totpEnabled?: boolean;
}

export interface AuthSession {
  token: string;
  user: AuthUser;
  expiresAt: number;
  backend: "mongodb" | "local";
  licenseKey?: string;
  deviceId?: string;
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
  totpCode?: string;
}

export interface LicenseSignInPayload {
  licenseKey: string;
  totpCode?: string;
}

export interface DeviceSession {
  id: string;
  deviceId: string;
  hostname: string;
  platform: string;
  appVersion?: string;
  createdAt: number;
  lastSeenAt: number;
  current: boolean;
  location?: string;
}

export interface TotpSetup {
  secret: string;
  otpauth: string;
  enabled: boolean;
}

export type AuthResult =
  | { ok: true; session: AuthSession }
  | { ok: false; error: string; requires2fa?: boolean };

export interface HeartbeatResult {
  valid: boolean;
  reason?: string;
}
