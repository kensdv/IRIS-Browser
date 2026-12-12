import CDP from "chrome-remote-interface";
import { spawn } from "child_process";
import net from "net";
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

  constructor() {
    this.binarySelector = new BinarySelector();
    this.fingerprintGenerator = new FingerprintGenerator();
  }

  private resolveVerifierHtmlPath(): string {
    const candidates = [
      // dist/main/fingerprint -> dist/verifier.html
      path.join(__dirname, "..", "..", "verifier.html"),
      path.join(app.getAppPath(), "dist", "verifier.html"),
      path.join(process.resourcesPath, "dist", "verifier.html")
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    }
    return candidates[0];
  }

  private getFreePort(): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = net.createServer();
      server.unref();
      server.on("error", reject);
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        const port = typeof address === "object" && address ? address.port : 0;
        server.close(() => resolve(port));
      });
    });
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

    // Get a free port dynamically
    const port = await this.getFreePort();

    // Launch Chrome with verifier page
    const binaryPath = this.binarySelector.resolve();
    const verifierHtmlPath = this.resolveVerifierHtmlPath();
    const args = [
      `--user-data-dir=${tempDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-features=Translate",
      `--remote-debugging-port=${port}`,
      headless ? "--headless=new" : "",
      verifierHtmlPath
    ].filter(Boolean);

    const child = spawn(binaryPath, args, {
      detached: true,
      stdio: "ignore"
    });

    // Wait until the CDP endpoint accepts connections (fixed sleeps are flaky).
    const cdpReady = await this.waitForCdp(port, 15000);
    if (!cdpReady) {
      this.killProcess(child.pid || 0);
      this.cleanupTempDir(tempDir);
      throw new Error(`Verifier CDP endpoint did not become ready on port ${port}`);
    }

    try {
      // Connect to the target that actually renders the verifier page. Without
      // an explicit target, CDP may attach to about:blank instead.
      const targets = (await CDP.List({ port })) as Array<{ id: string; type: string; url?: string }>;
      const verifierTarget =
        targets.find((target) => target.type === "page" && (target.url || "").includes("verifier.html")) ||
        targets.find((target) => target.type === "page");

      if (!verifierTarget) {
        throw new Error("Verifier page target not found");
      }

      const client = await CDP({ port, target: verifierTarget.id });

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
        expression: "window.irisVerifierResults || []",
        returnByValue: true
      });

      const score = await client.Runtime.evaluate({
        expression: "window.irisVerifierScore || 0",
        returnByValue: true
      });

      await client.close();

      // Cleanup (Chrome may still hold a file handle; retry and never fail the report).
      this.killProcess(child.pid || 0);
      this.cleanupTempDir(tempDir);

      return {
        score: score.result.value as number,
        results: results.result.value as VerifierResult[]
      };
    } catch (error) {
      this.killProcess(child.pid || 0);
      this.cleanupTempDir(tempDir);
      throw error;
    }
  }

  private async waitForCdp(port: number, timeoutMs: number): Promise<boolean> {
    const net = require("net");
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      const ok = await new Promise<boolean>((resolve) => {
        const socket = net.connect({ host: "127.0.0.1", port });
        const done = (value: boolean) => {
          socket.removeAllListeners();
          socket.destroy();
          resolve(value);
        };
        socket.once("connect", () => done(true));
        socket.once("error", () => done(false));
        socket.setTimeout(1000, () => done(false));
      });
      if (ok) return true;
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
    return false;
  }

  private cleanupTempDir(tempDir: string): void {
    try {
      fs.rmSync(tempDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 250 });
    } catch (error) {
      console.warn(`[IRIS] Could not remove verifier temp dir ${tempDir}: ${(error as Error).message}`);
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
