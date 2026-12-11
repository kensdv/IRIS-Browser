export interface HealthScoreResult {
  score: number;
  maxScore: number;
  breakdown: {
    ipStability: { score: number; weight: number; details: string };
    timezoneAlignment: { score: number; weight: number; details: string };
    fingerprintCompleteness: { score: number; weight: number; details: string };
    cookieFreshness: { score: number; weight: number; details: string };
    webRTCLeakStatus: { score: number; weight: number; details: string };
  };
  egressContext: string;
}

export class HealthScoreService {
  static calculate(
    profileId: string,
    egressMode: "proxy" | "vpn" | "direct",
    actualEgress: any,
    expectedEgress: any,
    fingerprint: any,
    cookieCount: number,
    webRTCLeakFree: boolean
  ): HealthScoreResult {
    const weights = {
      ipStability: 25,
      timezoneAlignment: 25,
      fingerprintCompleteness: 20,
      cookieFreshness: 15,
      webRTCLeakStatus: 15
    };

    // IP Stability (25 points)
    const ipStability = this.calculateIPStability(
      egressMode,
      actualEgress,
      expectedEgress
    );

    // Timezone/IP Alignment (25 points)
    const timezoneAlignment = this.calculateTimezoneAlignment(
      actualEgress,
      expectedEgress,
      fingerprint
    );

    // Fingerprint Completeness (20 points)
    const fingerprintCompleteness = this.calculateFingerprintCompleteness(fingerprint);

    // Cookie Freshness (15 points)
    const cookieFreshness = this.calculateCookieFreshness(cookieCount);

    // WebRTC Leak Status (15 points)
    const webRTCLeakStatus = this.calculateWebRTCLeakStatus(webRTCLeakFree, egressMode);

    const totalScore =
      ipStability.score * (weights.ipStability / 100) +
      timezoneAlignment.score * (weights.timezoneAlignment / 100) +
      fingerprintCompleteness.score * (weights.fingerprintCompleteness / 100) +
      cookieFreshness.score * (weights.cookieFreshness / 100) +
      webRTCLeakStatus.score * (weights.webRTCLeakStatus / 100);

    const maxScore = 100;

    // Build egress context string
    const egressContext = this.buildEgressContext(egressMode, actualEgress, expectedEgress);

    return {
      score: Math.round(totalScore),
      maxScore,
      breakdown: {
        ipStability: { score: ipStability.score, weight: weights.ipStability, details: ipStability.details },
        timezoneAlignment: { score: timezoneAlignment.score, weight: weights.timezoneAlignment, details: timezoneAlignment.details },
        fingerprintCompleteness: { score: fingerprintCompleteness.score, weight: weights.fingerprintCompleteness, details: fingerprintCompleteness.details },
        cookieFreshness: { score: cookieFreshness.score, weight: weights.cookieFreshness, details: cookieFreshness.details },
        webRTCLeakStatus: { score: webRTCLeakStatus.score, weight: weights.webRTCLeakStatus, details: webRTCLeakStatus.details }
      },
      egressContext
    };
  }

  private static calculateIPStability(
    egressMode: "proxy" | "vpn" | "direct",
    actualEgress: any,
    expectedEgress: any
  ): { score: number; details: string } {
    if (!actualEgress) {
      return { score: 0, details: "No egress data available" };
    }

    const ipType = actualEgress.ipType || "unknown";

    switch (egressMode) {
      case "proxy":
        // Proxy mode: check if IP type is residential/isp
        if (ipType === "residential" || ipType === "isp") {
          return { score: 100, details: `${ipType} IP (stable)` };
        } else if (ipType === "vpn") {
          return { score: 60, details: "Commercial VPN range (partial points)" };
        } else {
          return { score: 0, details: "Datacenter IP (unstable)" };
        }

      case "vpn":
        // VPN mode: check if IP type is not datacenter
        if (ipType === "residential" || ipType === "isp") {
          return { score: 100, details: `Dedicated/static ${ipType} IP (stable)` };
        } else if (ipType === "vpn") {
          return { score: 70, details: "Commercial VPN (partial points)" };
        } else {
          return { score: 0, details: "Datacenter IP (unstable)" };
        }

      case "direct":
        // Direct mode: partial points since it's the operator's own IP
        return { score: 50, details: "Direct connection (operator's IP)" };

      default:
        return { score: 0, details: "Unknown egress mode" };
    }
  }

  private static calculateTimezoneAlignment(
    actualEgress: any,
    expectedEgress: any,
    fingerprint: any
  ): { score: number; details: string } {
    if (!expectedEgress || !fingerprint) {
      return { score: 50, details: "No expected data" };
    }

    const expectedTimezone = expectedEgress.timezone || fingerprint.timezone;
    const actualTimezone = actualEgress?.timezone || "";

    if (expectedTimezone === actualTimezone) {
      return { score: 100, details: `Timezone aligned: ${actualTimezone}` };
    }

    // Partial points if same country/region
    if (actualEgress?.country === expectedEgress.country) {
      return { score: 50, details: `Same country, different timezone` };
    }

    return { score: 0, details: `Timezone mismatch: expected ${expectedTimezone}, got ${actualTimezone}` };
  }

  private static calculateFingerprintCompleteness(fingerprint: any): { score: number; details: string } {
    if (!fingerprint) {
      return { score: 0, details: "No fingerprint data" };
    }

    let score = 0;
    const requiredFields = [
      "userAgent",
      "platform",
      "language",
      "timezone",
      "screen",
      "hardware",
      "webgl"
    ];

    for (const field of requiredFields) {
      if (fingerprint[field]) {
        score += 100 / requiredFields.length;
      }
    }

    return {
      score: Math.round(score),
      details: `${Math.round(score)}% completeness (${requiredFields.filter(f => fingerprint[f]).length}/${requiredFields.length} fields)`
    };
  }

  private static calculateCookieFreshness(cookieCount: number): { score: number; details: string } {
    if (cookieCount === 0) {
      return { score: 0, details: "No cookies" };
    }

    // More cookies = higher score (capped at 100)
    const score = Math.min(cookieCount * 2, 100);
    return {
      score,
      details: `${cookieCount} cookies`
    };
  }

  private static calculateWebRTCLeakStatus(
    webRTCLeakFree: boolean,
    egressMode: "proxy" | "vpn" | "direct"
  ): { score: number; details: string } {
    if (webRTCLeakFree) {
      return { score: 100, details: "No WebRTC leaks" };
    }

    // Different scoring based on egress mode
    switch (egressMode) {
      case "proxy":
        return { score: 0, details: "WebRTC leak detected (proxy should prevent this)" };
      case "vpn":
        return { score: 50, details: "WebRTC leak detected (VPN should handle this)" };
      case "direct":
        return { score: 0, details: "WebRTC leak exposes real IP" };
      default:
        return { score: 0, details: "WebRTC leak detected" };
    }
  }

  private static buildEgressContext(
    egressMode: "proxy" | "vpn" | "direct",
    actualEgress: any,
    expectedEgress: any
  ): string {
    const mode = egressMode.toUpperCase();
    const location = actualEgress
      ? `${actualEgress.city}, ${actualEgress.country}`
      : "Unknown";
    const ipType = actualEgress?.ipType || "unknown";

    return `Score - ${mode} mode, ${location} ${ipType} IP`;
  }
}
