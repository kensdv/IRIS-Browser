import { EventEmitter } from "events";
import { spawn, ChildProcess } from "child_process";
import { app } from "electron";
import path from "path";
import fs from "fs";
import { FingerprintInjector } from "../fingerprint";
import { ProxyService } from "../proxy";
import { CookieService } from "../cookies";
import { cookiesRepository } from "../db/repositories";
import type { Proxy } from "@shared/proxy";

export interface RunningInstance {
  profileId: string;
  pid: number;
  port: number;
  startedAt: number;
  status: "starting" | "running" | "stopped" | "crashed";
  process: ChildProcess;
  proxy?: Proxy;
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
  private proxyService: ProxyService;
  private cookieService: CookieService;

  constructor() {
    super();
    this.fingerprintInjector = new FingerprintInjector();
    this.proxyService = new ProxyService();
    this.cookieService = new CookieService();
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
    injectionScript?: string,
    proxy?: Proxy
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

    if (proxy) {
      const proxyFlag = this.proxyService.getProxyFlag(proxy);
      args.push(`--proxy-server=${proxyFlag}`);
    }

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
      process: childProcess,
      proxy
    };

    this.instances.set(profileId, instance);

    childProcess.on("spawn", async () => {
      instance.status = "running";
      
      try {
        // Inject fingerprint first
        if (injectionScript) {
          await this.fingerprintInjector.inject("127.0.0.1", port, injectionScript);
        }
        
        // Setup proxy auth if needed
        if (proxy && proxy.username) {
          await this.setupProxyAuth(port, proxy);
        }

        // Apply cookies via CDP
        const cookies = cookiesRepository.list(profileId);
        if (cookies.length > 0) {
          const result = await this.cookieService.applyCookiesViaCDP(port, cookies, 50);
          console.log(`[IRIS] Applied ${result.success} cookies for ${profileId}, ${result.failed} failed`);
        }

        // Apply localStorage if present (from remote import)
        const profile = (await import("../db/repositories")).profilesRepository.getById(profileId);
        if (profile && profile.note) {
          const localStorageMatch = profile.note.match(/LocalStorage: (\[.*\])/s);
          if (localStorageMatch) {
            try {
              const localStorageData = JSON.parse(localStorageMatch[1]);
              await this.applyLocalStorageViaCDP(port, localStorageData);
              console.log(`[IRIS] Applied localStorage for ${profileId}`);
            } catch (error) {
              console.error(`[IRIS] Failed to apply localStorage:`, error);
            }
          }
        }
      } catch (error) {
        console.error(`[IRIS] Error during launch setup for ${profileId}:`, error);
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

    this.emit("status", {
      profileId,
      status: "starting",
      port,
      pid: instance.pid
    } as InstanceStatusEvent);

    return instance;
  }

  private async setupProxyAuth(port: number, proxy: Proxy): Promise<void> {
    try {
      const CDP = require("chrome-remote-interface");
      const client = await CDP({ port });
      
      await client.Fetch.enable();
      
      client.Fetch.authRequired(({ requestId, request }: any) => {
        const authChallenge = {
          username: proxy.username,
          password: proxy.password
        };
        client.Fetch.continueWithAuth({
          requestId,
          authChallenge
        });
      });
      
      await client.close();
      console.log(`[IRIS] Proxy auth configured for ${proxy.host}:${proxy.port}`);
    } catch (error) {
      console.error(`[IRIS] Failed to setup proxy auth:`, error);
    }
  }

  private async applyLocalStorageViaCDP(port: number, localStorageData: any[]): Promise<void> {
    try {
      const CDP = require("chrome-remote-interface");
      const client = await CDP({ port });
      
      // Group by origin
      const byOrigin = new Map<string, Record<string, any>>();
      for (const item of localStorageData) {
        if (!byOrigin.has(item.origin)) {
          byOrigin.set(item.origin, {});
        }
        Object.assign(byOrigin.get(item.origin)!, item.data);
      }

      // Inject localStorage for each origin
      for (const [origin, data] of byOrigin) {
        const keys = Object.keys(data);
        if (keys.length === 0) continue;

        const scriptData = JSON.stringify(data);
        const script = `
          (function() {
            try {
              const data = ${scriptData};
              Object.keys(data).forEach(key => {
                localStorage.setItem(key, data[key]);
              });
            } catch (e) {
              console.error('Failed to set localStorage:', e);
            }
          })();
        `;

        await client.Page.addScriptToEvaluateOnNewDocument({
          source: script,
          worldName: "iris-localstorage"
        });
      }

      await client.close();
    } catch (error) {
      console.error(`[IRIS] Failed to apply localStorage:`, error);
    }
  }

  stop(profileId: string): boolean {
    const instance = this.instances.get(profileId);
    if (!instance) {
      return false;
    }

    try {
      if (process.platform === "win32") {
        spawn("taskkill", ["/PID", String(instance.pid), "/T", "/F"], { stdio: "ignore" });
      } else {
        process.kill(instance.pid, "SIGTERM");
      }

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
    if (this.instances.has(profileId)) {
      throw new Error("Cannot cleanup data for running profile");
    }

    const userDataDir = this.getUserDataDir(profileId);
    if (fs.existsSync(userDataDir)) {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    }
  }
}
