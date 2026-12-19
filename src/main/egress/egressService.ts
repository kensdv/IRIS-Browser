import { exec } from "child_process";
import { promisify } from "util";
import type { EgressGeo, EgressCheckResult } from "../../shared/egress";

const execAsync = promisify(exec);

export type GeoData = EgressGeo;
export type { EgressCheckResult } from "../../shared/egress";

export class EgressService {
  private static currentEgress: GeoData | null = null;
  private static lastEgressCheck: number = 0;
  private static pollInterval: number = 60000; // 60 seconds

  static async getPublicIP(proxy?: any): Promise<string> {
    // Query a public IP echo endpoint
    const fetch = require("node-fetch");
    const endpoints = [
      "https://api.ipify.org",
      "https://api64.ipify.org",
      "https://ifconfig.me/ip"
    ];

    for (const endpoint of endpoints) {
      try {
        const options: any = { timeout: 10000 };
        if (proxy) {
          options.agent = this.proxyAgent(proxy);
        }
        const response = await fetch(endpoint, options);
        if (response.ok) {
          return await response.text();
        }
      } catch (error) {
        continue;
      }
    }

    throw new Error("Failed to get public IP from all endpoints");
  }

  /**
   * node-fetch needs a real Agent instance. Passing the Proxy row straight to
   * https-proxy-agent (or using the module object as a constructor) fails, and
   * SOCKS5 proxies need their own agent, so build the URL here.
   */
  private static proxyAgent(proxy: any): any {
    const type = String(proxy.type || "http").toLowerCase();
    const auth = proxy.username
      ? `${encodeURIComponent(proxy.username)}:${encodeURIComponent(proxy.password || "")}@`
      : "";
    const url = `${type}://${auth}${proxy.host}:${proxy.port}`;

    if (type.startsWith("socks")) {
      const { SocksProxyAgent } = require("socks-proxy-agent");
      return new SocksProxyAgent(url);
    }

    const { HttpsProxyAgent } = require("https-proxy-agent");
    return new HttpsProxyAgent(url);
  }

  static async geolocateIP(ip: string): Promise<GeoData> {
    // Use ip-api.com for geolocation
    const fetch = require("node-fetch");
    const response = await fetch(`http://ip-api.com/json/${ip}`, { timeout: 10000 });
    const data = await response.json();

    if (data.status !== "success") {
      throw new Error(`Geolocation failed: ${data.message}`);
    }

    // Extract ASN
    const asn = data.as ? data.as.split(" ")[0] : "Unknown";

    // Infer IP type
    const ipType = this.inferIPType(asn, data.isp);

    // ip-api returns the IANA timezone; only fall back to the small mapping
    // when an endpoint omits it.
    const countryCode = String(data.countryCode || "").toUpperCase();
    const timezone = data.timezone || this.getTimezoneFromGeo(countryCode, data.region);

    return {
      ip: data.query,
      country: data.country,
      countryCode,
      region: data.regionName,
      city: data.city,
      asn,
      ipType,
      timezone
    };
  }

  static inferIPType(asn: string, isp: string): "residential" | "isp" | "datacenter" | "vpn" {
    // Commercial VPN ASNs
    const vpnASNs = new Set([
      "AS13335", "AS16509", "AS15169", "AS14061", "AS20473",
      "AS16276", "AS32475", "AS50300", "AS9009", "AS39869"
    ]);

    // Datacenter ASNs
    const datacenterASNs = new Set([
      "AS41564", "AS53667", "AS51167", "AS24940", "AS31019",
      "AS209940", "AS16276"
    ]);

    const vpnISPs = new Set([
      "NordVPN", "ExpressVPN", "Surfshark", "CyberGhost", "Private Internet Access",
      "ProtonVPN", "Hide.me", "TunnelBear", "Windscribe"
    ]);

    const asnUpper = asn.toUpperCase();
    if (vpnASNs.has(asnUpper) || vpnISPs.has(isp)) {
      return "vpn";
    }

    if (datacenterASNs.has(asnUpper)) {
      return "datacenter";
    }

    return "residential";
  }

  static getTimezoneFromGeo(country: string, region: string): string {
    // Simplified timezone mapping
    const timezoneMap: Record<string, string> = {
      "US": "America/New_York",
      "GB": "Europe/London",
      "DE": "Europe/Berlin",
      "FR": "Europe/Paris",
      "AE": "Asia/Dubai",
      "SA": "Asia/Riyadh",
      "NG": "Africa/Lagos",
      "IN": "Asia/Kolkata",
      "JP": "Asia/Tokyo",
      "AU": "Australia/Sydney"
    };

    return timezoneMap[country] || "UTC";
  }

  static async getCurrentEgress(proxy?: any): Promise<GeoData> {
    const now = Date.now();
    if (this.currentEgress && !proxy && (now - this.lastEgressCheck) < this.pollInterval) {
      return this.currentEgress;
    }

    const ip = await this.getPublicIP(proxy);
    const geo = await this.geolocateIP(ip);

    if (!proxy) {
      this.currentEgress = geo;
      this.lastEgressCheck = now;
    }

    return geo;
  }

  static async checkEgressMatch(
    profileId: string,
    egressMode: "proxy" | "vpn" | "direct",
    proxy?: any,
    expectedGeoJson?: string
  ): Promise<EgressCheckResult> {
    const actual = await this.getCurrentEgress(egressMode === "proxy" ? proxy : undefined);
    const expected: EgressGeo | null = expectedGeoJson ? JSON.parse(expectedGeoJson) : null;

    const mismatches: string[] = [];
    const warnings: string[] = [];

    if (expected) {
      const expectedCountry = String(expected.countryCode || expected.country || "").trim();
      const actualCountry = String(actual.countryCode || actual.country || "").trim();

      if (expectedCountry && !this.countryMatches(expectedCountry, actualCountry, expected.country, actual.country)) {
        mismatches.push(
          `Country mismatch: expected ${expected.countryCode || expected.country}, got ${
            actual.countryCode || actual.country
          }`
        );
      }

      // Only compare fields the profile actually specifies. A Quick Profile
      // that picks a country and timezone must not fail because it has no city.
      if (expected.city && actual.city) {
        if (this.normalize(expected.city) !== this.normalize(actual.city)) {
          if (expected.region && actual.region && this.normalize(expected.region) === this.normalize(actual.region)) {
            warnings.push(`City mismatch: expected ${expected.city}, got ${actual.city} (same region)`);
          } else {
            mismatches.push(`City mismatch: expected ${expected.city}, got ${actual.city} (different region)`);
          }
        }
      }

      if (expected.timezone && actual.timezone && expected.timezone !== actual.timezone) {
        mismatches.push(`Timezone mismatch: expected ${expected.timezone}, got ${actual.timezone}`);
      }

      // IP type warning
      if (actual.ipType === "datacenter") {
        warnings.push("Datacenter IP detected - may be flagged by social platforms");
      } else if (actual.ipType === "vpn") {
        warnings.push("Commercial VPN range detected - may be flagged by social platforms");
      }
    }

    return {
      passed: mismatches.length === 0,
      actual,
      expected,
      mismatches,
      warnings
    };
  }

  private static normalize(value?: string): string {
    return String(value || "").trim().toLowerCase();
  }

  /**
   * Expected geo may carry either an ISO code ("NG") or a full country name
   * ("Nigeria"), depending on where the profile came from. Compare both forms
   * so a code never falsely mismatches the full name returned by ip-api.
   */
  private static countryMatches(
    expected: string,
    actual: string,
    expectedName?: string,
    actualName?: string
  ): boolean {
    if (!expected) return true;
    if (this.normalize(expected) === this.normalize(actual)) return true;
    if (expectedName && actualName && this.normalize(expectedName) === this.normalize(actualName)) {
      return true;
    }
    return false;
  }

  static startEgressPoll(callback: (egress: GeoData) => void): void {
    setInterval(async () => {
      try {
        const egress = await this.getCurrentEgress();
        callback(egress);
      } catch (error) {
        console.error("[IRIS] Egress poll error:", error);
      }
    }, this.pollInterval);
  }

  static getEgressStatus(): { egress: GeoData | null; lastCheck: number } {
    return {
      egress: this.currentEgress,
      lastCheck: this.lastEgressCheck
    };
  }
}
