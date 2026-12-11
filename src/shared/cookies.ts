export interface ParsedCookie {
  domain: string;
  name: string;
  value: string;
  path: string;
  expires?: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: "strict" | "lax" | "none";
}

export interface ImportResult {
  cookies: ParsedCookie[];
  format: string;
  skipped: number;
  conflicts: number;
}
