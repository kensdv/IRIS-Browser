export interface RotatingCookieLike {
  domain: string;
  name: string;
  value?: string;
  path?: string;
  expires?: number;
}

const RTS_NAME = /^__Secure-([13])PSIDRTS$/i;
const GOOGLE_DOMAIN = /(^|\.)google\.com$/i;

/**
 * Google's DBSC/rotating-token cookies use a short-lived `__Secure-[13]PSIDRTS`
 * pair alongside the longer-lived `__Secure-[13]PSIDTS` pair. A harvest that is
 * imported after the RTS expiry used to drop the cookie entirely, leaving Gmail
 * signed out even though the matching PSIDTS token is still valid. When the
 * RTS value is still present, keep it alive for as long as its matching PSIDTS
 * token (same domain and path), rather than dropping it at import/launch time.
 */
export function repairGoogleRotatingCookies<T extends RotatingCookieLike>(
  cookies: T[],
  now: number = Date.now()
): T[] {
  const byKey = new Map<string, T>();
  for (const cookie of cookies) {
    if (!cookie || !cookie.domain || !cookie.name) continue;
    byKey.set(
      `${cookie.domain.toLowerCase()}|${cookie.name.toLowerCase()}|${cookie.path || "/"}`,
      cookie
    );
  }

  const nearExpiry = now + 10 * 60 * 1000;
  return cookies.map((cookie) => {
    if (!cookie || !cookie.domain || !cookie.name) return cookie;
    const match = RTS_NAME.exec(cookie.name);
    if (!match || !GOOGLE_DOMAIN.test(cookie.domain)) return cookie;
    if (!cookie.value) return cookie;

    const expiry = Number(cookie.expires || 0);
    if (expiry > nearExpiry) return cookie;

    const tsName = `__Secure-${match[1]}PSIDTS`;
    const ts = byKey.get(
      `${cookie.domain.toLowerCase()}|${tsName.toLowerCase()}|${cookie.path || "/"}`
    );
    if (!ts) return cookie;

    const tsExpiry = Number(ts.expires || 0);
    if (!Number.isFinite(tsExpiry) || tsExpiry <= now || tsExpiry <= expiry) {
      return cookie;
    }
    return { ...cookie, expires: tsExpiry };
  });
}
