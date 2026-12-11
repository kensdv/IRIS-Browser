import { exec } from "child_process";
import { promisify } from "util";

const execAsync = promisify(exec);

export interface GeoData {
  ip: string;
  country: string;
  region: string;
  city: string;
  asn: string;
  ipType: "residential" | "isp" | "datacenter" | "vpn";
  timezone: string;
}

export interface EgressCheckResult {
  passed: boolean;
  actual: GeoData;
  expected: GeoData | null;
  mismatches: string[];
  warnings: string[];
}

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
        const options: any = {};
        if (proxy) {
          options.agent = new (require("https-proxy-agent"))(proxy);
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

  static async geolocateIP(ip: string): Promise<GeoData> {
    // Use ip-api.com for geolocation
    const fetch = require("node-fetch");
    const response = await fetch(`http://ip-api.com/json/${ip}`);
    const data = await response.json();

    if (data.status !== "success") {
      throw new Error(`Geolocation failed: ${data.message}`);
    }

    // Extract ASN
    const asn = data.as ? data.as.split(" ")[0] : "Unknown";

    // Infer IP type
    const ipType = this.inferIPType(asn, data.isp);

    // Derive timezone from country/region (simplified)
    const timezone = this.getTimezoneFromGeo(data.country, data.region);

    return {
      ip: data.query,
      country: data.country,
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
    const expected = expectedGeoJson ? JSON.parse(expectedGeoJson) : null;

    const mismatches: string[] = [];
    const warnings: string[] = [];

    if (expected) {
      // Country must match
      if (actual.country !== expected.country) {
        mismatches.push(`Country mismatch: expected ${expected.country}, got ${actual.country}`);
      }

      // City should match
      if (actual.city !== expected.city) {
        if (actual.region === expected.region) {
          warnings.push(`City mismatch: expected ${expected.city}, got ${actual.city} (same region)`);
        } else {
          mismatches.push(`City mismatch: expected ${expected.city}, got ${actual.city} (different region)`);
        }
      }

      // Timezone should match
      if (actual.timezone !== expected.timezone) {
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
