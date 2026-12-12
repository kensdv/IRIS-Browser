import { safeStorage } from "electron";
import type { Proxy, CreateProxy, UpdateProxy, ProxyCheckResult } from "@shared/proxy";

export class ProxyService {
  private static ENCRYPTION_KEY = "iris-proxy-passwords";

  encryptPassword(password: string): string {
    if (!password) return "";
    const encrypted = safeStorage.encryptString(password);
    return encrypted.toString("base64");
  }

  decryptPassword(encryptedPassword: string): string {
    if (!encryptedPassword) return "";
    try {
      const buffer = Buffer.from(encryptedPassword, "base64");
      return safeStorage.decryptString(buffer);
    } catch (error) {
      console.error("Failed to decrypt password:", error);
      return "";
    }
  }

  parseProxyLine(line: string): CreateProxy | null {
    const match = line.match(/^(https?):\/\/(?:([^:]+):([^@]+)@)?([^:]+):(\d+)$/);
    if (!match) return null;

    const [, type, username, password, host, port] = match;
    return {
      label: `Imported ${host}:${port}`,
      type: type as Proxy["type"],
      host,
      port: parseInt(port, 10),
      username,
      password
    };
  }

  parseCSVLine(line: string): CreateProxy | null {
    const parts = line.split(",").map(p => p.trim());
    if (parts.length < 4) return null;

    const [label, type, host, port, username, password] = parts;
    return {
      label,
      type: type as Proxy["type"],
      host,
      port: parseInt(port, 10),
      username: username || undefined,
      password: password || undefined
    };
  }

  /**
   * Verify that a proxy actually routes traffic, then enrich it with the
   * egress IP and its geolocation. HTTP(S) proxies are exercised end to end;
   * SOCKS/SSH proxies get a TCP reachability check (no socks agent bundled).
   */
  async checkProxy(proxy: Proxy, targetUrl: string = "https://api.ipify.org?format=json"): Promise<ProxyCheckResult> {
    const startTime = Date.now();
    try {
      if (proxy.kind === "vpn") {
        // A VPN config cannot be dialled without the tunnel; treat a present
        // config as available and let the browser report the real egress.
        const ok = Boolean(proxy.vpn_config || proxy.host);
        return {
          proxyId: proxy.id,
          success: ok,
          error: ok ? undefined : "No VPN configuration",
          responseTime: Date.now() - startTime
        };
      }

      if (proxy.type === "socks4" || proxy.type === "socks5" || proxy.type === "ssh") {
        const reachable = await this.testTcp(proxy.host, proxy.port, 6000);
        return {
          proxyId: proxy.id,
          success: reachable,
          error: reachable ? undefined : `Cannot reach ${proxy.host}:${proxy.port}`,
          responseTime: Date.now() - startTime
        };
      }

      const auth = proxy.username
        ? `${encodeURIComponent(proxy.username)}:${encodeURIComponent(proxy.password || "")}@`
        : "";
      const agentUrl = `${proxy.type}://${auth}${proxy.host}:${proxy.port}`;
      const HttpsProxyAgent = require("https-proxy-agent");
      const fetch = require("node-fetch");
      const agent = new HttpsProxyAgent(agentUrl);

      const response = await fetch(targetUrl, { agent, timeout: 10000 });
      if (!response.ok) {
        throw new Error(`Proxy returned HTTP ${response.status}`);
      }
      const body = await response.json().catch(() => ({}));
      const ip: string | undefined = body.ip;

      let geo: any = {};
      if (ip) {
        try {
          const geoResponse = await fetch(
            `http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,countryCode,city,isp,org,as,timezone,query`
          );
          if (geoResponse.ok) {
            const parsed = await geoResponse.json();
            if (parsed.status === "success") geo = parsed;
          }
        } catch {
          // Geolocation is best-effort; the proxy is already proven working.
        }
      }

      return {
        proxyId: proxy.id,
        success: true,
        responseTime: Date.now() - startTime,
        ip,
        country: geo.country,
        country_code: geo.countryCode,
        city: geo.city,
        isp: geo.isp,
        connection_type: geo.as || geo.org,
        timezone: geo.timezone,
        network_fingerprint: geo.org,
        udp: false
      };
    } catch (error) {
      return {
        proxyId: proxy.id,
        success: false,
        error: (error as Error).message,
        responseTime: Date.now() - startTime
      };
    }
  }

  private testTcp(host: string, port: number, timeoutMs: number): Promise<boolean> {
    const net = require("net");
    return new Promise((resolve) => {
      const socket = net.connect({ host, port });
      const finish = (ok: boolean) => {
        socket.removeAllListeners();
        socket.destroy();
        resolve(ok);
      };
      socket.setTimeout(timeoutMs);
      socket.once("connect", () => finish(true));
      socket.once("timeout", () => finish(false));
      socket.once("error", () => finish(false));
    });
  }

  getProxyFlag(proxy: Proxy): string {
    const auth = proxy.username ? `${proxy.username}:${this.decryptPassword(proxy.password || "")}@` : "";
    return `${proxy.type}://${auth}${proxy.host}:${proxy.port}`;
  }
}
