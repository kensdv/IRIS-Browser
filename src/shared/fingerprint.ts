export interface Fingerprint {
  fingerprintVersion: number;
  /** Actual engine version the profile was launched with, when known. */
  engineVersion?: string;
  userAgent: string;
  platform: string;
  appVersion: string;
  vendor: string;
  language: string;
  languages: string[];
  timezone: string;
  locale: string;
  screen: {
    width: number;
    height: number;
    availWidth: number;
    availHeight: number;
    colorDepth: number;
    pixelRatio: number;
  };
  hardware: {
    hardwareConcurrency: number;
    deviceMemory: number;
  };
  webgl: {
    vendor: string;
    renderer: string;
  };
  canvasNoiseSeed: number;
  audioNoiseSeed: number;
  fonts: string[];
  webrtcMode: "proxy" | "disabled" | "real";
  mediaDevices: {
    audioInput: number;
    audioOutput: number;
    videoInput: number;
  };
}

export interface FingerprintPreset {
  id: string;
  name: string;
  description: string;
  fingerprint: Fingerprint;
}

export type FingerprintMode = "preset" | "random" | "manual" | "remote";

export interface ConsistencyIssue {
  field: string;
  severity: "error" | "warning";
  message: string;
}

export interface VerifierResult {
  name: string;
  expected: string;
  actual: string;
  pass: boolean;
}

export interface VerifierReport {
  score: number;
  results: VerifierResult[];
}
