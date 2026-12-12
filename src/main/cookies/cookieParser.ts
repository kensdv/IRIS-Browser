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
      if (trimmed.includes("cookies")) {
        return this.parsePlaywrightStorageState(trimmed);
      }
      return this.parseEditThisCookie(trimmed);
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
    const lines = content.split("\n").filter(line => line.trim() && !line.startsWith("#"));
    const cookies: ParsedCookie[] = [];
    let skipped = 0;

    for (const line of lines) {
      const parts = line.split("\t");
      if (parts.length < 7) {
        skipped++;
        continue;
      }

      const [domain, flag, path, secure, expires, name, value] = parts;
      
      cookies.push({
        // Keep the leading dot: it marks a domain cookie that must be sent to
        // every subdomain. Stripping it turned logins into host-only cookies.
        domain,
        name,
        value,
        path: path || "/",
        expires: expires && expires !== "0" ? toMillis(expires) : undefined,
        httpOnly: flag === "TRUE",
        secure: secure === "TRUE",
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
      if (!cookie.domain || !cookie.name) {
        skipped++;
        continue;
      }

      cookies.push({
        domain: cookie.domain,
        name: cookie.name,
        value: cookie.value || "",
        path: cookie.path || "/",
        expires: toMillis(cookie.expirationDate ?? cookie.expires),
        httpOnly: cookie.httpOnly || false,
        secure: cookie.secure || false,
        sameSite: this.normalizeSameSite(cookie.sameSite)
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
      if (!cookie.domain || !cookie.name) {
        skipped++;
        continue;
      }

      cookies.push({
        domain: cookie.domain,
        name: cookie.name,
        value: cookie.value || "",
        path: cookie.path || "/",
        expires: toMillis(cookie.expires),
        httpOnly: cookie.httpOnly || false,
        secure: cookie.secure || false,
        sameSite: this.normalizeSameSite(cookie.sameSite)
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

  private normalizeSameSite(value: any): "strict" | "lax" | "none" {
    if (!value) return "lax";
    const normalized = String(value).toLowerCase();
    if (normalized === "strict") return "strict";
    if (normalized === "none") return "none";
    return "lax";
  }

  exportToNetscape(cookies: Cookie[]): string {
    const lines = [
      "# Netscape HTTP Cookie File",
      "# This is a generated file. Do not edit.",
      ""
    ];

    for (const cookie of cookies) {
      const flag = cookie.http_only ? "TRUE" : "FALSE";
      const secure = cookie.secure ? "TRUE" : "FALSE";
      const expires = cookie.expires ? Math.floor(cookie.expires / 1000) : "0";
      
      lines.push([
        cookie.domain,
        flag,
        cookie.path,
        secure,
        expires,
        cookie.name,
        cookie.value
      ].join("\t"));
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
