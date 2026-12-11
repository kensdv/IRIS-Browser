import { EventEmitter } from "events";
import { spawn, ChildProcess } from "child_process";
import { app } from "electron";
import path from "path";
import fs from "fs";
import { FingerprintInjector } from "../fingerprint";

export interface RunningInstance {
  profileId: string;
  pid: number;
  port: number;
  startedAt: number;
  status: "starting" | "running" | "stopped" | "crashed";
  process: ChildProcess;
}

export interface InstanceStatusEvent {
  profileId: string;
  status: RunningInstance["status"];
  port?: number;
  pid?: number;
}

export class ProcessManager extends EventEmitter {
  private instances: Map<string, RunningInstance> = new Map();
  private portPool: Set<number> = new Set();
  private basePort = 9222;
  private fingerprintInjector: FingerprintInjector;

  constructor() {
    super();
    this.fingerprintInjector = new FingerprintInjector();
  }

  private getNextPort(): number {
    let port = this.basePort;
    while (this.portPool.has(port)) {
      port++;
    }
    this.portPool.add(port);
    return port;
  }

  private releasePort(port: number): void {
    this.portPool.delete(port);
  }

  private getUserDataDir(profileId: string): string {
    const userDataPath = app.getPath("userData");
    return path.join(userDataPath, "profiles", profileId, "chrome-data");
  }

  private ensureUserDataDir(profileId: string): void {
    const dir = this.getUserDataDir(profileId);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  launch(
    profileId: string,
    binaryPath: string,
    startUrl?: string,
    injectionScript?: string
  ): RunningInstance {
    if (this.instances.has(profileId)) {
      throw new Error(`Profile ${profileId} is already running`);
    }

    this.ensureUserDataDir(profileId);
    const userDataDir = this.getUserDataDir(profileId);
    const port = this.getNextPort();

    const args = [
      `--user-data-dir=${userDataDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-features=Translate",
      `--remote-debugging-port=${port}`,
      "--disable-background-networking",
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-breakpad",
      "--disable-component-extensions-with-background-pages",
      "--disable-dev-shm-usage",
      "--disable-extensions",
      "--disable-features=site-per-process",
      "--disable-gpu",
      "--disable-sync",
      "--disable-translate",
      "--hide-scrollbars",
      "--metrics-recording-only",
      "--mute-audio",
      "--no-first-run",
      "--safebrowsing-disable-auto-update",
      "--enable-automation"
    ];

    if (startUrl) {
      args.push(startUrl);
    } else {
      args.push("about:blank");
    }

    const childProcess = spawn(binaryPath, args, {
      detached: true,
      stdio: "ignore"
    });

    childProcess.unref();

    const instance: RunningInstance = {
      profileId,
      pid: childProcess.pid || 0,
      port,
      startedAt: Date.now(),
      status: "starting",
      process: childProcess
    };

    this.instances.set(profileId, instance);

    // Monitor process
    childProcess.on("spawn", async () => {
      instance.status = "running";
      
      // Inject fingerprint if provided
      if (injectionScript) {
        try {
          await this.fingerprintInjector.inject("127.0.0.1", port, injectionScript);
        } catch (error) {
          console.error(`[IRIS] Failed to inject fingerprint for ${profileId}:`, error);
        }
      }
      
      this.emit("status", {
        profileId,
        status: "running",
        port,
        pid: instance.pid
      } as InstanceStatusEvent);
    });

    childProcess.on("exit", (code, signal) => {
      instance.status = code === 0 ? "stopped" : "crashed";
      this.releasePort(port);
      this.instances.delete(profileId);
      this.emit("status", {
        profileId,
        status: instance.status
      } as InstanceStatusEvent);
    });

    childProcess.on("error", (error) => {
      instance.status = "crashed";
      this.releasePort(port);
      this.instances.delete(profileId);
      this.emit("status", {
        profileId,
        status: "crashed"
      } as InstanceStatusEvent);
      console.error(`Profile ${profileId} process error:`, error);
    });

    // Initial status event
    this.emit("status", {
      profileId,
      status: "starting",
      port,
      pid: instance.pid
    } as InstanceStatusEvent);

    return instance;
  }

  stop(profileId: string): boolean {
    const instance = this.instances.get(profileId);
    if (!instance) {
      return false;
    }

    try {
      // Try graceful shutdown first
      if (process.platform === "win32") {
        spawn("taskkill", ["/PID", String(instance.pid), "/T", "/F"], { stdio: "ignore" });
      } else {
        process.kill(instance.pid, "SIGTERM");
      }

      // Force kill after 5 seconds if still running
      setTimeout(() => {
        if (this.instances.has(profileId)) {
          try {
            process.kill(instance.pid, "SIGKILL");
          } catch {
            // Already dead
          }
        }
      }, 5000);

      return true;
    } catch (error) {
      console.error(`Failed to stop profile ${profileId}:`, error);
      return false;
    }
  }

  getInstance(profileId: string): RunningInstance | undefined {
    return this.instances.get(profileId);
  }

  getAllInstances(): RunningInstance[] {
    return Array.from(this.instances.values());
  }

  stopAll(): void {
    const profileIds = Array.from(this.instances.keys());
    for (const profileId of profileIds) {
      this.stop(profileId);
    }
  }

  cleanupProfileData(profileId: string): void {
    // Don't cleanup if running
    if (this.instances.has(profileId)) {
      throw new Error("Cannot cleanup data for running profile");
    }

    const userDataDir = this.getUserDataDir(profileId);
    if (fs.existsSync(userDataDir)) {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  }
}
