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
    const trimmed = line.trim();
    if (!trimmed) return null;
    const match = trimmed.match(
      /^(socks5h|socks5|socks4|https|http|ssh):\/\/(?:([^:@]+):([^@]*)@)?(.+):(\d{1,5})$/i
    );
    if (!match) return null;

    const [, rawType, username, password, host, port] = match;
    const normalizedType = rawType.toLowerCase() === "socks5h" ? "socks5" : rawType.toLowerCase();
    const cleanHost = host.replace(/^\[|\]$/g, "");
    return {
      label: `Imported ${cleanHost}:${port}`,
      type: normalizedType as Proxy["type"],
      host: cleanHost,
      port: parseInt(port, 10),
      username: username ? decodeURIComponent(username) : undefined,
      password: password !== undefined ? decodeURIComponent(password) : undefined
    };
  }

  parseCSVLine(line: string): CreateProxy | null {
    const parts = line.split(",").map((p) => p.trim());
    if (parts.length < 4) return null;

    const [label, rawType, rawHost, rawPort, username, ...rest] = parts;
    let type = rawType.toLowerCase();
    let host = rawHost;
    const scheme = host.match(/^(socks5h|socks5|socks4|https|http|ssh):\/\/(.+)$/i);
    if (scheme) {
      type = scheme[1].toLowerCase();
      host = scheme[2];
    }
    if (type === "socks5h") type = "socks5";
    let port = Number(rawPort);
    if (!Number.isFinite(port) || port <= 0) {
      const hp = host.match(/^(.+):(\d{1,5})$/);
      if (hp) {
        host = hp[1];
        port = Number(hp[2]);
      }
    }
    if (!Number.isFinite(port) || port <= 0 || port > 65535) return null;
    return {
      label,
      type: type as Proxy["type"],
      host,
      port,
      username: username || undefined,
      password: rest.length ? rest.join(",") : undefined
    };
  }

  /**
   * Verify that a proxy actually routes traffic, then enrich it with the
   * egress IP and its geolocation. HTTP(S), SOCKS4 and SOCKS5 proxies are
   * exercised end to end so the stored country/city can match a profile.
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

      if (proxy.type === "ssh") {
        // A TCP connect proves nothing: the proxy can be up and still reject
        // bad credentials. Perform the handshake and CONNECT.
        const result = await this.testSocks5(proxy, "example.com", 443);
        return {
          proxyId: proxy.id,
          success: result.ok,
          error: result.ok ? undefined : result.error,
          responseTime: Date.now() - startTime
        };
      }

      const auth = proxy.username
        ? `${encodeURIComponent(proxy.username)}:${encodeURIComponent(proxy.password || "")}@`
        : "";
      const agentUrl = `${proxy.type}://${auth}${proxy.host}:${proxy.port}`;
      const fetch = require("node-fetch");
      let agent: any;
      if (proxy.type.startsWith("socks")) {
        const { SocksProxyAgent } = require("socks-proxy-agent");
        agent = new SocksProxyAgent(agentUrl);
      } else {
        const { HttpsProxyAgent } = require("https-proxy-agent");
        agent = new HttpsProxyAgent(agentUrl);
      }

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

  /**
   * Full SOCKS5 handshake including username/password auth and a CONNECT.
   * This is what tells a working proxy from a reachable-but-rejecting one.
   */
  private testSocks5(
    proxy: Proxy,
    targetHost: string,
    targetPort: number
  ): Promise<{ ok: boolean; error?: string }> {
    const net = require("net");
    return new Promise((resolve) => {
      const socket = net.connect({ host: proxy.host, port: proxy.port });
      let buffer = Buffer.alloc(0);
      let phase: "method" | "auth" | "connect" = "method";
      let settled = false;

      const done = (ok: boolean, error?: string) => {
        if (settled) return;
        settled = true;
        socket.destroy();
        resolve({ ok, error });
      };

      const sendConnect = () => {
        const name = Buffer.from(targetHost, "utf8");
        socket.write(
          Buffer.concat([
            Buffer.from([5, 1, 0, 3, name.length]),
            name,
            Buffer.from([(targetPort >> 8) & 0xff, targetPort & 0xff])
          ])
        );
        phase = "connect";
      };

      socket.setTimeout(8000, () => done(false, `SOCKS5 timeout during ${phase}`));
      socket.once("error", (error: Error) => done(false, error.message));
      socket.once("connect", () => {
        const methods = proxy.username ? [0x00, 0x02] : [0x00];
        socket.write(Buffer.from([5, methods.length, ...methods]));
      });
      socket.on("data", (chunk: Buffer) => {
        buffer = Buffer.concat([buffer, chunk]);

        if (phase === "method") {
          if (buffer.length < 2) return;
          const method = buffer[1];
          buffer = buffer.subarray(2);
          if (method === 0x02 && proxy.username) {
            const user = Buffer.from(proxy.username, "utf8");
            const pass = Buffer.from(proxy.password || "", "utf8");
            socket.write(
              Buffer.concat([
                Buffer.from([1, user.length]),
                user,
                Buffer.from([pass.length]),
                pass
              ])
            );
            phase = "auth";
            return;
          }
          if (method === 0x00) {
            sendConnect();
            return;
          }
          done(false, "SOCKS5 proxy rejected the offered authentication methods");
          return;
        }

        if (phase === "auth") {
          if (buffer.length < 2) return;
          const status = buffer[1];
          buffer = buffer.subarray(2);
          if (status !== 0) {
            done(false, "SOCKS5 authentication failed (check username/password)");
            return;
          }
          sendConnect();
          return;
        }

        if (buffer.length < 5) return;
        const atyp = buffer[3];
        const addressLength = atyp === 1 ? 4 : atyp === 4 ? 16 : atyp === 3 ? 1 + buffer[4] : 0;
        if (buffer.length < 4 + addressLength + 2) return;
        const code = buffer[1];
        done(code === 0, code === 0 ? undefined : `SOCKS5 CONNECT failed (code ${code})`);
      });
    });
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

  /**
   * The value for --proxy-server. Chromium parses this as scheme://host:port
   * only: credentials here make it treat the username as the host and fail
   * with ERR_NO_SUPPORTED_PROXIES. Auth is handled by the local relay (or
   * CDP), and SSH proxies are tunnelled as SOCKS5.
   */
  getProxyFlag(proxy: Proxy): string {
    const scheme = proxy.type === "ssh" ? "socks5" : proxy.type;
    return `${scheme}://${proxy.host}:${proxy.port}`;
  }
}
