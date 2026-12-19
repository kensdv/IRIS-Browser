import CDP from "chrome-remote-interface";
import type { Cookie } from "@shared/database";
import { repairGoogleRotatingCookies } from "./googleRotatingCookies";

export interface CookieApplyResult {
  success: number;
  failed: number;
  failedCookies: string[];
}

export class CookieService {
  async applyCookiesViaCDP(
    port: number,
    cookies: Cookie[],
    batchSize: number = 50,
    fallbackUrl?: string,
    skipExisting: boolean = false
  ): Promise<CookieApplyResult> {
    let success = 0;
    let failed = 0;
    const failedCookies: string[] = [];

    try {
      const client = await CDP({ port });
      await client.Network.enable();

      // Chrome rotates session tokens (Google's __Secure-1PSIDTS, for
      // example) and writes the new values into its own cookie store. On a
      // normal launch the stored snapshot is older than the browser's jar;
      // re-applying it logs the session out. Only fill in cookies the
      // browser does not already have, unless an import explicitly asked for
      // a full re-apply.
      let existing: Set<string> | null = null;
      if (skipExisting) {
        const all = await client.Network.getAllCookies();
        existing = new Set(
          (all.cookies || [])
            .filter((c) => Boolean(c.value))
            .map((c) => `${c.domain}|${c.name}|${c.path}`)
        );
      }

      const activeCookies = repairGoogleRotatingCookies(cookies);
      for (let i = 0; i < activeCookies.length; i += batchSize) {
        const batch = activeCookies.slice(i, i + batchSize);

        const promises = batch.map(async (cookie) => {
          try {
            if (existing && existing.has(`${cookie.domain}|${cookie.name}|${cookie.path}`)) {
              return true;
            }
            // __Secure-* and __Host-* names are only accepted on a secure
            // origin; some harvesters record secure=false for them.
            const secure = cookie.secure === 1 || /^(__Secure-|__Host-)/i.test(cookie.name);
            // Chrome requires SameSite=None cookies to be Secure. An imported
            // cookie that is not secure would otherwise be rejected silently.
            const sameSite = cookie.same_site === "none" && !secure
              ? "Lax"
              : this.normalizeSameSite(cookie.same_site);
            const hasDomain = Boolean(cookie.domain && cookie.domain.trim());
            // `__Secure-*` and `__Host-*` cookies are only accepted when the
            // setter is a secure origin. Setting them with no URL made Chrome
            // treat about:blank as the origin and reject them ("Sanitizing
            // cookie failed"), which silently dropped Gmail's auth cookies.
            const domainCookie = hasDomain && cookie.domain.trim().startsWith(".");
            const host = hasDomain ? cookie.domain.trim().replace(/^\./, "") : "";
            const url = hasDomain
              ? `https://${host}${cookie.path || "/"}`
              : fallbackUrl;
            await client.Network.setCookie({
              ...(url ? { url } : {}),
              // Host-only cookies must omit `domain`; `__Host-*` requires it.
              ...(domainCookie ? { domain: cookie.domain } : {}),
              name: cookie.name,
              value: cookie.value || "",
              path: cookie.path || "/",
              expires: cookie.expires ? Math.floor(cookie.expires / 1000) : undefined,
              httpOnly: cookie.http_only === 1,
              secure,
              sameSite
            });
            return true;
          } catch (error) {
            console.error(
              `[IRIS] Failed to set cookie ${cookie.domain}/${cookie.name}:`,
              (error as Error).message
            );
            failedCookies.push(`${cookie.domain}/${cookie.name}`);
            return false;
          }
        });

        const results = await Promise.all(promises);
        success += results.filter(r => r).length;
        failed += results.filter(r => !r).length;
      }

      await client.close();
    } catch (error) {
      console.error("Failed to apply cookies via CDP:", error);
      failed = cookies.length;
      failedCookies.push(...cookies.map((cookie) => `${cookie.domain}/${cookie.name}`));
    }

    return { success, failed, failedCookies };
  }

  private normalizeSameSite(value: "strict" | "lax" | "none"): "Strict" | "Lax" | "None" {
    if (value === "strict") return "Strict";
    if (value === "none") return "None";
    return "Lax";
  }
}
