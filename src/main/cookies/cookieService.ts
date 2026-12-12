import CDP from "chrome-remote-interface";
import type { Cookie } from "@shared/database";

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
    fallbackUrl?: string
  ): Promise<CookieApplyResult> {
    let success = 0;
    let failed = 0;
    const failedCookies: string[] = [];

    try {
      const client = await CDP({ port });
      await client.Network.enable();

      for (let i = 0; i < cookies.length; i += batchSize) {
        const batch = cookies.slice(i, i + batchSize);

        const promises = batch.map(async (cookie) => {
          try {
            // Chrome requires SameSite=None cookies to be Secure. An imported
            // cookie that is not secure would otherwise be rejected silently.
            const sameSite = cookie.same_site === "none" && cookie.secure !== 1
              ? "Lax"
              : this.normalizeSameSite(cookie.same_site);
            const hasDomain = Boolean(cookie.domain && cookie.domain.trim());
            await client.Network.setCookie({
              ...(hasDomain
                ? { domain: cookie.domain }
                : fallbackUrl
                  ? { url: fallbackUrl }
                  : {}),
              name: cookie.name,
              value: cookie.value || "",
              path: cookie.path || "/",
              expires: cookie.expires ? Math.floor(cookie.expires / 1000) : undefined,
              httpOnly: cookie.http_only === 1,
              secure: cookie.secure === 1,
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
