import CDP from "chrome-remote-interface";
import type { Cookie } from "@shared/database";

export class CookieService {
  async applyCookiesViaCDP(port: number, cookies: Cookie[], batchSize: number = 50): Promise<{ success: number; failed: number }> {
    let success = 0;
    let failed = 0;

    try {
      const client = await CDP({ port });
      await client.Network.enable();

      for (let i = 0; i < cookies.length; i += batchSize) {
        const batch = cookies.slice(i, i + batchSize);
        
        const promises = batch.map(async (cookie) => {
          try {
            await client.Network.setCookie({
              domain: cookie.domain,
              name: cookie.name,
              value: cookie.value || "",
              path: cookie.path,
              expires: cookie.expires ? Math.floor(cookie.expires / 1000) : undefined,
              httpOnly: cookie.http_only === 1,
              secure: cookie.secure === 1,
              sameSite: this.normalizeSameSite(cookie.same_site)
            });
            return true;
          } catch (error) {
            console.error(`Failed to set cookie ${cookie.name}:`, error);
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
    }

    return { success, failed };
  }

  private normalizeSameSite(value: "strict" | "lax" | "none"): "Strict" | "Lax" | "None" {
    if (value === "strict") return "Strict";
    if (value === "none") return "None";
    return "Lax";
  }
}
