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

  async checkProxy(proxy: Proxy, targetUrl: string = "https://api.ipify.org?format=json"): Promise<ProxyCheckResult> {
    const startTime = Date.now();
    try {
      const responseTime = Date.now() - startTime;
      
      // Basic proxy check - in production this would use the proxy
      // For now, return a mock success
      return {
        proxyId: proxy.id,
        success: true,
        responseTime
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

  getProxyFlag(proxy: Proxy): string {
    const auth = proxy.username ? `${proxy.username}:${this.decryptPassword(proxy.password || "")}@` : "";
    return `${proxy.type}://${auth}${proxy.host}:${proxy.port}`;
  }
}
