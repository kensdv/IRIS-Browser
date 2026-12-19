import type { Cookie } from "@shared/database";
import type { ParsedCookie, ImportResult } from "@shared/cookies";

function toMillis(value: unknown): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return undefined;
  // Chrome extensions and Playwright storage state express expiry in seconds;
  // the database and CDP code use milliseconds.
  return numeric < 1_000_000_000_000 ? Math.round(numeric * 1000) : Math.round(numeric);
}

export class CookieParser {
  async parse(content: string, filename?: string): Promise<ImportResult> {
    const trimmed = content.trim();
    
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      // Detect the shape, not a substring. A bare EditThisCookie array used
      // to be treated as Playwright whenever any cookie name contained
      // "cookies", which silently produced zero cookies.
      try {
        const json = JSON.parse(trimmed);
        if (Array.isArray(json)) {
          return this.parseEditThisCookie(trimmed);
        }
        if (json && typeof json === "object" && Array.isArray(json.cookies)) {
          return this.parsePlaywrightStorageState(trimmed);
        }
        return this.parseEditThisCookie(trimmed);
      } catch {
        return this.parseEditThisCookie(trimmed);
      }
    }
    
    if (trimmed.includes("\t")) {
      return this.parseNetscape(trimmed);
    }
    
    if (trimmed.includes("=") && !trimmed.includes("\n")) {
      return this.parseDocumentCookie(trimmed);
    }
    
    if (trimmed.includes("\n")) {
      return this.parseNetscape(trimmed);
    }
    
    throw new Error("Unable to detect cookie format");
  }

  private parseNetscape(content: string): ImportResult {
    // Windows exports use CRLF. Splitting on "\n" alone left a trailing \r in
    // the value, and Chrome rejected every cookie with "Sanitizing cookie
    // failed". #HttpOnly_ is the Netscape marker for an HttpOnly cookie, not
    // a comment.
    const lines = content.split(/\r?\n/);
    const cookies: ParsedCookie[] = [];
    let skipped = 0;

    for (const rawLine of lines) {
      let line = rawLine;
      if (!line.trim()) continue;

      let httpOnly = false;
      if (line.startsWith("#HttpOnly_")) {
        httpOnly = true;
        line = line.slice("#HttpOnly_".length);
      } else if (line.startsWith("#")) {
        continue;
      }

      const parts = line.split("\t");
      if (parts.length < 7) {
        skipped++;
        continue;
      }

      // Trim only the fixed metadata columns; keep the value byte-for-byte
      // (minus a stray CR) so signed tokens are not altered.
      const [domain, , path, secure, expires, name, ...valueParts] = parts;
      const value = valueParts.join("\t").replace(/\r$/, "");

      cookies.push({
        // Keep the leading dot: it marks a domain cookie that must be sent to
        // every subdomain. Stripping it turned logins into host-only cookies.
        domain,
        name,
        value,
        path: path || "/",
        expires: expires && expires !== "0" ? toMillis(expires) : undefined,
        httpOnly,
        secure: secure.toUpperCase() === "TRUE",
        sameSite: "lax"
      });
    }

    return { cookies, format: "Netscape", skipped, conflicts: 0 };
  }

  private parseEditThisCookie(content: string): ImportResult {
    const json = JSON.parse(content);
    const cookiesArray = Array.isArray(json) ? json : (json.cookies || []);
    const cookies: ParsedCookie[] = [];
    let skipped = 0;

    for (const cookie of cookiesArray) {
      // ChromElevator's raw cookies.raw.json uses host/is_secure/is_httponly.
      const domain = cookie.domain || cookie.host;
      const name = cookie.name;
      if (!domain || !name) {
        skipped++;
        continue;
      }
      let expiresValue = cookie.expirationDate ?? cookie.expires;
      // Chromium raw exports use microseconds since 1601-01-01.
      if (typeof expiresValue === "number" && expiresValue > 1e15) {
        expiresValue = Math.floor(expiresValue / 1000) - 11644473600000;
      }
      const secure =
        Boolean(cookie.secure ?? cookie.is_secure) ||
        /^(__Secure-|__Host-)/i.test(String(name));
      cookies.push({
        domain: String(domain),
        name: String(name),
        value: cookie.value || "",
        path: cookie.path || "/",
        expires: toMillis(expiresValue),
        httpOnly: Boolean(cookie.httpOnly ?? cookie.is_httponly),
        secure,
        sameSite: this.normalizeSameSite(cookie.sameSite ?? cookie.same_site, String(name))
      });
    }

    return { cookies, format: "EditThisCookie", skipped, conflicts: 0 };
  }

  private parsePlaywrightStorageState(content: string): ImportResult {
    const json = JSON.parse(content);
    const cookiesArray = json.cookies || [];
    const cookies: ParsedCookie[] = [];
    let skipped = 0;

    for (const cookie of cookiesArray) {
      const domain = cookie.domain || cookie.host;
      const name = cookie.name;
      if (!domain || !name) {
        skipped++;
        continue;
      }
      let expiresValue = cookie.expires ?? cookie.expirationDate;
      if (typeof expiresValue === "number" && expiresValue > 1e15) {
        expiresValue = Math.floor(expiresValue / 1000) - 11644473600000;
      }
      const secure =
        Boolean(cookie.secure ?? cookie.is_secure) ||
        /^(__Secure-|__Host-)/i.test(String(name));
      cookies.push({
        domain: String(domain),
        name: String(name),
        value: cookie.value || "",
        path: cookie.path || "/",
        expires: toMillis(expiresValue),
        httpOnly: Boolean(cookie.httpOnly ?? cookie.is_httponly),
        secure,
        sameSite: this.normalizeSameSite(cookie.sameSite ?? cookie.same_site, String(name))
      });
    }

    return { cookies, format: "Playwright", skipped, conflicts: 0 };
  }

  private parseDocumentCookie(content: string): ImportResult {
    const cookies: ParsedCookie[] = [];
    const pairs = content.split(";").map(p => p.trim());

    for (const pair of pairs) {
      const [name, ...valueParts] = pair.split("=");
      if (!name) continue;

      cookies.push({
        domain: "",
        name: name.trim(),
        value: valueParts.join("=").trim(),
        path: "/",
        expires: undefined,
        httpOnly: false,
        secure: false,
        sameSite: "lax"
      });
    }

    return { cookies, format: "Document.cookie", skipped: 0, conflicts: 0 };
  }

  private normalizeSameSite(value: any, name?: string): "strict" | "lax" | "none" {
    let result: "strict" | "lax" | "none" = "lax";
    if (value !== undefined && value !== null && value !== "") {
      const raw = String(value).trim().toLowerCase();
      // Chrome's raw cookies table uses 0 = no restriction (None), 1 = Lax,
      // 2 = Strict and -1 = unspecified.
      if (raw === "0") result = "none";
      else if (raw === "2" || raw === "strict") result = "strict";
      else if (raw === "none" || raw === "no_restriction") result = "none";
    }
    // Google's cross-site auth cookies are always SameSite=None. Some old
    // harvests lost the samesite column and wrote every cookie as Lax; those
    // cookies are then dropped from accounts.google.com iframes and the
    // session looks logged out. Restore the known cross-site ones by name.
    if (result === "lax" && name && (/^__Secure-3P/i.test(name) || /^__Secure-OSID$/i.test(name))) {
      return "none";
    }
    return result;
  }

  exportToNetscape(cookies: Cookie[]): string {
    const lines = [
      "# Netscape HTTP Cookie File",
      "# This is a generated file. Do not edit.",
      ""
    ];

    for (const cookie of cookies) {
      const domain = cookie.domain || "";
      const includeSubdomains = domain.trim().startsWith(".") ? "TRUE" : "FALSE";
      const secure = cookie.secure ? "TRUE" : "FALSE";
      const expires = cookie.expires ? Math.floor(cookie.expires / 1000) : "0";
      const prefix = cookie.http_only ? "#HttpOnly_" : "";
      const value = String(cookie.value ?? "").replace(/\r?\n/g, " ");

      lines.push(
        [
          `${prefix}${domain}`,
          includeSubdomains,
          cookie.path || "/",
          secure,
          expires,
          cookie.name,
          value
        ].join("\t")
      );
    }

    return lines.join("\n");
  }

  exportToEditThisCookie(cookies: Cookie[]): string {
    const exportCookies = cookies.map(cookie => ({
      domain: cookie.domain,
      name: cookie.name,
      value: cookie.value,
      path: cookie.path,
      expirationDate: cookie.expires ? Math.floor(cookie.expires / 1000) : undefined,
      httpOnly: cookie.http_only === 1,
      secure: cookie.secure === 1,
      sameSite: cookie.same_site
    }));

    return JSON.stringify(exportCookies, null, 2);
  }

  exportToPlaywright(cookies: Cookie[]): string {
    const exportCookies = cookies.map(cookie => ({
      name: cookie.name,
      value: cookie.value,
      domain: cookie.domain,
      path: cookie.path,
      expires: cookie.expires ? Math.floor(cookie.expires / 1000) : -1,
      httpOnly: cookie.http_only === 1,
      secure: cookie.secure === 1,
      sameSite: cookie.same_site
    }));

    return JSON.stringify({ cookies: exportCookies }, null, 2);
  }
}
