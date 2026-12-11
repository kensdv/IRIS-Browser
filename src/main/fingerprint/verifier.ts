import CDP from "chrome-remote-interface";
import { spawn } from "child_process";
import path from "path";
import fs from "fs";
import { app } from "electron";
import { BinarySelector } from "../browser";
import type { Fingerprint, FingerprintMode } from "@shared/fingerprint";
import { FingerprintGenerator } from "./generator";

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

export class FingerprintVerifier {
  private binarySelector: BinarySelector;
  private fingerprintGenerator: FingerprintGenerator;
  private verifierHtmlPath: string;

  constructor() {
    this.binarySelector = new BinarySelector();
    this.fingerprintGenerator = new FingerprintGenerator();
    this.verifierHtmlPath = path.join(__dirname, "verifier.html");
  }

  async verifyProfile(
    fingerprintMode: FingerprintMode,
    fingerprintPresetId: string | undefined,
    manualFingerprint: Fingerprint | undefined,
    headless: boolean = true
  ): Promise<VerifierReport> {
    // Generate fingerprint
    const fingerprint = this.fingerprintGenerator.generate(
      fingerprintMode,
      fingerprintPresetId,
      manualFingerprint
    );

    // Generate injection script
    const injectionScript = this.fingerprintGenerator.generateInjectionScript(fingerprint);

    // Create temporary user data dir
    const tempDir = path.join(app.getPath("temp"), `iris-verify-${Date.now()}`);
    fs.mkdirSync(tempDir, { recursive: true });

    // Get a free port
    const port = 9333;

    // Launch Chrome with verifier page
    const binaryPath = this.binarySelector.resolve();
    const args = [
      `--user-data-dir=${tempDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-features=Translate",
      `--remote-debugging-port=${port}`,
      headless ? "--headless=new" : "",
      `--load-extension=${path.join(__dirname, "..", "..", "..", "temp-verifier")}`,
      this.verifierHtmlPath
    ].filter(Boolean);

    const child = spawn(binaryPath, args, {
      detached: true,
      stdio: "ignore"
    });

    // Wait for CDP connection
    await new Promise((resolve) => setTimeout(resolve, 2000));

    try {
      // Connect via CDP
      const client = await CDP({ port });
      
      // Inject fingerprint
      await client.Page.enable();
      await client.Page.addScriptToEvaluateOnNewDocument({
        source: injectionScript
      });

      // Reload to apply injection
      await client.Page.reload();

      // Wait for page to load and verifier to finish
      await new Promise((resolve) => setTimeout(resolve, 3000));

      // Get results from page
      const results = await client.Runtime.evaluate({
        expression: "window.irisVerifierResults || []"
      });

      const score = await client.Runtime.evaluate({
        expression: "window.irisVerifierScore || 0"
      });

      await client.close();

      // Cleanup
      this.killProcess(child.pid || 0);
      fs.rmSync(tempDir, { recursive: true, force: true });

      return {
        score: score.result.value as number,
        results: results.result.value as VerifierResult[]
      };
    } catch (error) {
      this.killProcess(child.pid || 0);
      fs.rmSync(tempDir, { recursive: true, force: true });
      throw error;
    }
  }

  private killProcess(pid: number): void {
    try {
      if (process.platform === "win32") {
        spawn("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
      } else {
        process.kill(pid, "SIGTERM");
      }
    } catch {
      // Ignore
    }
  }
}
