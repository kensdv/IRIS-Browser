import { EventEmitter } from "events";
import { spawn, execSync, ChildProcess } from "child_process";
import http from "http";
import { app, screen } from "electron";
import path from "path";
import fs from "fs";
import { FingerprintGenerator, FingerprintInjector } from "../fingerprint";
import type { UserAgentOverride, FingerprintEmulation } from "../fingerprint";
import type { Fingerprint } from "@shared/fingerprint";
import { ProxyService, startProxyRelay, ProxyRelay } from "../proxy";
import { CookieService } from "../cookies";
import { cookiesRepository, extensionsRepository, profilesRepository } from "../db/repositories";
import { prepareExtensions } from "../extensions";
import { getLandingPageUrl } from "./LandingPage";
import { setProfileWindowIcon } from "./WindowIcon";
import type { Proxy } from "@shared/proxy";

export interface RunningInstance {
  profileId: string;
  pid: number;
  port: number;
  startedAt: number;
  status: "starting" | "running" | "stopped" | "crashed";
  process: ChildProcess;
  proxy?: Proxy;
  /** Loopback relay that carries the proxy's credentials for Chromium. */
  relay?: ProxyRelay;
  proxyAuthClient?: any;
  /** Per-launch token so stale async callbacks cannot affect a newer instance. */
  generation?: number;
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
  private fingerprintGenerator: FingerprintGenerator;
  private proxyService: ProxyService;
  private cookieService: CookieService;

  constructor() {
    super();
    this.fingerprintInjector = new FingerprintInjector();
    this.fingerprintGenerator = new FingerprintGenerator();
    this.proxyService = new ProxyService();
    this.cookieService = new CookieService();
  }

  private getListeningPorts(): Set<number> {
    const ports = new Set<number>();
    try {
      const command =
        process.platform === "win32"
          ? "netstat -ano -p tcp"
          : process.platform === "darwin"
            ? "lsof -nP -iTCP -sTCP:LISTEN"
            : "ss -ltn";
      const output = execSync(command, { encoding: "utf-8", timeout: 3000, stdio: ["ignore", "pipe", "ignore"] });
      const matches = output.match(/:(\d{2,5})\b/g) || [];
      for (const match of matches) {
        const value = Number(match.slice(1));
        if (Number.isFinite(value)) ports.add(value);
      }
    } catch {
      // Port probing is best-effort; fall back to the pool check only.
    }
    return ports;
  }

  private getNextPort(): number {
    const inUse = this.getListeningPorts();
    let port = this.basePort;
    while (this.portPool.has(port) || inUse.has(port)) {
      port++;
    }
    this.portPool.add(port);
    return port;
  }

  private releasePort(port: number): void {
    this.portPool.delete(port);
  }

  private getUserDataDir(profileId: string): string {
    const root = path.join(app.getPath("userData"), "profiles", profileId);
    // Chrome builds its AppUserModelID from the user-data folder name. Every
    // profile used to share "chrome-data", so Windows grouped all profile
    // windows under one taskbar button. A unique folder name gives each
    // profile its own taskbar entry.
    const tag = profileId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 12) || "profile";
    const dir = path.join(root, `chrome-${tag}`);
    const legacy = path.join(root, "chrome-data");

    if (!fs.existsSync(dir) && fs.existsSync(legacy)) {
      try {
        fs.renameSync(legacy, dir);
      } catch {
        // Chrome may still hold the folder open; use it for this launch and
        // migrate on the next one.
        return legacy;
      }
    }

    return dir;
  }

  private ensureUserDataDir(profileId: string): void {
    const dir = this.getUserDataDir(profileId);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  /**
   * Marker written by a cookie import. Its presence means the stored cookies
   * must overwrite the browser's jar once on the next launch; without it, a
   * launch only fills in missing cookies so Chrome's rotated session tokens
   * survive.
   */
  private cookiesPendingFile(profileId: string): string {
    return path.join(app.getPath("userData"), "profiles", profileId, "cookies-pending");
  }

  /**
   * Chrome holds a singleton lock on its user-data-dir. If a previous IRIS
   * session left Chrome running (or crashed), a fresh launch is forwarded to
   * that hidden instance and exits immediately, so IRIS thinks the launch
   * failed while an untracked window stays open. Kill any process still bound
   * to this profile directory before starting a new one.
   */
  private sessionFile(profileId: string): string {
    return path.join(app.getPath("userData"), "profiles", profileId, "last-tabs.json");
  }

  private readSavedTabs(profileId: string): string[] {
    try {
      const raw = fs.readFileSync(this.sessionFile(profileId), "utf8");
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed?.tabs)) return [];
      return parsed.tabs.filter((url: unknown) => typeof url === "string" && /^https?:/i.test(url));
    } catch {
      return [];
    }
  }

  private saveTabs(profileId: string, tabs: string[]): void {
    try {
      const file = this.sessionFile(profileId);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(
        file,
        JSON.stringify({ tabs, savedAt: Date.now() }, null, 2),
        "utf8"
      );
    } catch {
      // Session state is best effort; closing must still proceed.
    }
  }

  private async captureTabs(port: number): Promise<string[]> {
    const targets = await this.getJson(port, "/json/list");
    const seen = new Set<string>();
    const tabs: string[] = [];
    for (const target of targets) {
      if (target?.type !== "page") continue;
      const url = String(target.url || "");
      if (!/^https?:/i.test(url)) continue;
      if (seen.has(url)) continue;
      seen.add(url);
      tabs.push(url);
    }
    return tabs.slice(0, 30);
  }

  /**
   * Reopen the tabs that were saved when the profile was last closed.
   *
   * Tabs are created blank first and navigated only after `beforeNavigate`
   * runs. Creating them with their real URL meant the first request left
   * before the fingerprint override was attached, so restored tabs sent the
   * native platform in Client Hints while the UA claimed another OS.
   */
  private async restoreTabs(
    port: number,
    urls: string[],
    beforeNavigate?: () => Promise<void>
  ): Promise<void> {
    const tabs = Array.from(new Set(urls)).slice(0, 30);
    if (tabs.length === 0) return;

    const targets = await this.getJson(port, "/json/list");
    const blank =
      targets.find((target: any) => target.type === "page" && target.url === "about:blank") ||
      targets.find((target: any) => target.type === "page");

    const opened: Array<{ url: string; target: any }> = [];
    if (blank) opened.push({ url: tabs[0], target: blank });

    for (const url of tabs.slice(1)) {
      const target = await this.createBlankTab(port);
      if (target) opened.push({ url, target });
    }

    if (beforeNavigate) {
      await beforeNavigate();
    }

    const CDP = require("chrome-remote-interface");
    for (const entry of opened) {
      try {
        const client = await CDP({ target: entry.target.webSocketDebuggerUrl });
        try {
          await client.Page.enable();
          await client.Page.navigate({ url: entry.url });
        } finally {
          await client.close();
        }
      } catch (error) {
        console.warn(
          `[IRIS] Could not restore tab ${entry.url}:`,
          (error as Error).message
        );
      }
    }
  }

  /** Create an about:blank tab. Chrome 111+ only accepts PUT for /json/new. */
  private createBlankTab(port: number): Promise<any | undefined> {
    return new Promise((resolve) => {
      const request = http.request(
        {
          host: "127.0.0.1",
          port,
          path: "/json/new?about:blank",
          method: "PUT",
          timeout: 3000
        },
        (response) => {
          let body = "";
          response.on("data", (chunk) => (body += chunk));
          response.on("end", () => {
            try {
              resolve(JSON.parse(body));
            } catch {
              resolve(undefined);
            }
          });
        }
      );
      request.on("error", () => resolve(undefined));
      request.on("timeout", () => {
        request.destroy();
        resolve(undefined);
      });
      request.end();
    });
  }

  private killOrphanedBrowsers(userDataDir: string): void {
    try {
      if (process.platform === "win32") {
        const escaped = userDataDir.replace(/'/g, "''");
        const script =
          `$dir = '${escaped}'; ` +
          `Get-CimInstance Win32_Process | ` +
          `Where-Object { ($_.Name -like 'iris-*.exe' -or $_.Name -ieq 'chrome.exe' -or $_.Name -ieq 'msedge.exe' -or $_.Name -ieq 'brave.exe' -or $_.Name -ieq 'vivaldi.exe') -and $_.CommandLine -like ('*' + $dir + '*') } | ` +
          `ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
        execSync(
          `powershell -NoProfile -NonInteractive -Command "${script.replace(/"/g, '\\"')}"`,
          { stdio: "ignore", windowsHide: true, timeout: 15000 }
        );
      } else {
        execSync(`pkill -f ${JSON.stringify(userDataDir)}`, { stdio: "ignore", timeout: 10000 });
      }
    } catch {
      // Best effort: if the cleanup fails, Chrome's own singleton handling applies.
    }

    // A lock file left by a killed process would make the next launch defer to
    // a browser that no longer exists.
    for (const lock of ["lockfile", "SingletonLock", "SingletonSocket", "SingletonCookie"]) {
      try {
        fs.rmSync(path.join(userDataDir, lock), { force: true });
      } catch {
        // Ignore.
      }
    }
  }

  /**
   * Chromium rejects credentials in --proxy-server and cannot authenticate to
   * SOCKS5 over CDP, so authenticated proxies get a local relay. Chromium then
   * talks to an unauthenticated loopback endpoint.
   */
  private async createRelay(proxy?: Proxy): Promise<{ proxy?: Proxy; relay?: ProxyRelay }> {
    if (!proxy || !proxy.username) return { proxy };
    if (proxy.type !== "socks5" && proxy.type !== "http") return { proxy };

    try {
      const relay = await startProxyRelay({
        type: proxy.type,
        host: proxy.host,
        port: proxy.port,
        username: proxy.username,
        password: proxy.password || ""
      });
      return {
        relay,
        proxy: { ...proxy, host: "127.0.0.1", port: relay.port, username: undefined, password: undefined }
      };
    } catch (error) {
      console.warn(`[IRIS] Could not start proxy relay for ${proxy.host}:${proxy.port}:`, (error as Error).message);
      return { proxy };
    }
  }

  async launch(
    profileId: string,
    binaryPath: string,
    startUrl?: string,
    injectionScript?: string,
    proxy?: Proxy,
    iconPath?: string,
    fingerprint?: Fingerprint
  ): Promise<RunningInstance> {
    if (this.instances.has(profileId)) {
      throw new Error(`Profile ${profileId} is already running`);
    }

    this.ensureUserDataDir(profileId);
    const userDataDir = this.getUserDataDir(profileId);
    this.killOrphanedBrowsers(userDataDir);
    const port = this.getNextPort();

    const relayed = await this.createRelay(proxy);
    const chromeProxy = relayed.proxy;

    // Start on a blank page, apply cookies/extensions/fingerprint, then
    // navigate. Starting at the real URL raced all of that setup.
    const requestedUrl = startUrl && startUrl !== "about:blank" && startUrl !== "chrome://newtab/"
      ? startUrl
      : undefined;

    // Read the engine version before launch so the command-line UA, the
    // injected values and Client Hints all name the version actually running.
    const engineVersion = fingerprint ? this.getBinaryVersion(binaryPath) : undefined;
    const alignedFingerprint = fingerprint
      ? this.fingerprintGenerator.normalize(fingerprint, engineVersion)
      : undefined;

    const args = [
      `--user-data-dir=${userDataDir}`,
      "--no-first-run",
      "--no-default-browser-check",
      // Chrome reads only the last --disable-features switch, so every
      // feature belongs in one list. Device Bound Session Credentials bind a
      // Google sign-in to this machine's TPM; with them off, a session
      // created in IRIS (and exported cookies) works on another machine.
      "--disable-features=Translate,site-per-process,EnableBoundSessionCredentials,DeviceBoundSessions,DeviceBoundSessionsForRestrictedSites",
      `--remote-debugging-port=${port}`,
      "--disable-background-networking",
      "--disable-background-timer-throttling",
      "--disable-backgrounding-occluded-windows",
      "--disable-breakpad",
      "--disable-component-extensions-with-background-pages",
      "--disable-dev-shm-usage",
      "--enable-unsafe-extension-debugging",
      "--disable-gpu",
      "--disable-sync",
      "--disable-translate",
      "--hide-scrollbars",
      "--metrics-recording-only",
      "--mute-audio",
      "--no-first-run",
      "--safebrowsing-disable-auto-update",
      // Do not pass --enable-automation: it shows the "Chrome is being
      // controlled by automated test software" infobar and sets
      // navigator.webdriver = true. CDP works without it. Do not add
      // --disable-blink-features either; Chrome shows an "unsupported
      // command-line flag" infobar for it.
      "--disable-infobars"
    ];

    if (chromeProxy) {
      const proxyFlag = this.proxyService.getProxyFlag(chromeProxy);
      args.push(`--proxy-server=${proxyFlag}`);
      // Keep WebRTC on the proxy path; without this Chrome can send STUN
      // straight from the real interface and expose the local public IP.
      args.push("--force-webrtc-ip-handling-policy=disable_non_proxied_udp");
    }

    // Language flags make the very first HTTP request agree with the spoofed
    // navigator values. The UA flag covers the first request too; CDP then
    // aligns Client Hints once the engine version is known.
    if (alignedFingerprint) {
      const language = (alignedFingerprint.language || "").trim();
      const acceptLanguage = alignedFingerprint.languages?.length
        ? alignedFingerprint.languages.join(",")
        : language;
      if (language) args.push(`--lang=${language}`);
      if (acceptLanguage) args.push(`--accept-lang=${acceptLanguage}`);
      if (alignedFingerprint.userAgent) {
        args.push(`--user-agent=${alignedFingerprint.userAgent}`);
      }

      // Keep the window inside the spoofed screen. A real 1032px-tall window
      // on a screen that claims 900px is an easy consistency check.
      const availWidth = alignedFingerprint.screen?.availWidth || 1920;
      const availHeight = alignedFingerprint.screen?.availHeight || 1040;
      let windowWidth = Math.max(1024, Math.min(availWidth, 1600));
      let windowHeight = Math.max(700, Math.min(availHeight - 40, 900));

      // Open in the middle of the real display instead of pinned to the
      // top-left corner. The window keeps the normal Chrome frame, so it can
      // be resized, maximized or sent fullscreen (F11) like any browser.
      let positionX = 0;
      let positionY = 0;
      try {
        const work = screen.getPrimaryDisplay().workAreaSize;
        windowWidth = Math.min(windowWidth, work.width - 40);
        windowHeight = Math.min(windowHeight, work.height - 60);
        positionX = Math.max(0, Math.round((work.width - windowWidth) / 2));
        positionY = Math.max(0, Math.round((work.height - windowHeight) / 2));
      } catch {
        // No display info (headless/smoke test); Chrome picks its own spot.
      }

      args.push(`--window-size=${windowWidth},${windowHeight}`);
      if (positionX || positionY) {
        args.push(`--window-position=${positionX},${positionY}`);
      }
    }

    args.push("about:blank");

    const childProcess = spawn(binaryPath, args, {
      detached: true,
      stdio: "ignore"
    });

    childProcess.unref();

    const runningInstance: RunningInstance = {
      profileId,
      pid: childProcess.pid || 0,
      port,
      startedAt: Date.now(),
      status: "starting",
      process: childProcess,
      proxy,
      relay: relayed.relay
    };
    let exited = false;

    this.instances.set(profileId, runningInstance);
    if (iconPath) {
      setProfileWindowIcon(userDataDir, iconPath);
    }

    childProcess.on("spawn", async () => {
      // Wait until the CDP endpoint is actually accepting connections before
      // injecting. Injecting on 'spawn' is too early and silently fails.
      const cdpReady = await this.waitForCdp(port, 10000);
      if (!cdpReady) {
        console.warn(`[IRIS] CDP endpoint for ${profileId} not ready after 10s; continuing`);
      }
      if (exited) return;

      // Align the stored fingerprint with the actual engine version before
      // injecting. Profiles can be months old; a UA that claims Chrome 131
      // while the engine is 158 is a direct inconsistency signal.
      let activeScript = injectionScript;
      let userAgentOverride: UserAgentOverride | undefined;
      let emulation: FingerprintEmulation | undefined;
      if (alignedFingerprint) {
        const runtimeVersion = (await this.getEngineVersion(port)) || engineVersion;
        const aligned = runtimeVersion
          ? this.fingerprintGenerator.normalize(alignedFingerprint, runtimeVersion)
          : alignedFingerprint;
        activeScript = this.fingerprintGenerator.generateInjectionScript(aligned);
        userAgentOverride = this.fingerprintGenerator.buildUserAgentOverride(
          aligned,
          runtimeVersion || engineVersion
        );
        emulation = {
          timezone: aligned.timezone,
          locale: aligned.locale || aligned.language,
          hardwareConcurrency: aligned.hardware?.hardwareConcurrency
        };
      }

      const profile = profilesRepository.getById(profileId);
      let targetUrl = requestedUrl;
      if (!targetUrl && profile) {
        try {
          targetUrl = await getLandingPageUrl({
            id: profile.id,
            name: profile.name,
            icon: profile.icon,
            source_os: profile.source_os
          });
        } catch (error) {
          console.warn(`[IRIS] Could not build the landing page for ${profileId}:`, (error as Error).message);
        }
      }

      try {
        // Inject fingerprint first
        if (activeScript) {
          try {
            await this.fingerprintInjector.inject("127.0.0.1", port, activeScript, userAgentOverride, emulation);
          } catch (error) {
            console.error(`[IRIS] Fingerprint injection failed for ${profileId}:`, error);
          }
        }

        // Setup proxy auth if needed. Relayed proxies already authenticate
        // inside the relay, so this only covers direct (no-relay) proxies.
        if (chromeProxy && chromeProxy.username) {
          try {
            runningInstance.proxyAuthClient = await this.setupProxyAuth(port, chromeProxy);
          } catch (error) {
            console.error(`[IRIS] Proxy auth setup failed for ${profileId}:`, error);
          }
        }

        // Apply cookies before the first navigation so the start page sees
        // them. Imported cookies used to be set after the page had loaded.
        try {
          const cookies = cookiesRepository.list(profileId);
          if (cookies.length > 0) {
            const pending = this.cookiesPendingFile(profileId);
            const result = await this.cookieService.applyCookiesViaCDP(
              port,
              cookies,
              50,
              targetUrl,
              !fs.existsSync(pending)
            );
            if (fs.existsSync(pending)) {
              try {
                fs.rmSync(pending, { force: true });
              } catch {
                // Best effort; a stale marker only forces one extra apply.
              }
            }
            console.log(
              `[IRIS] Applied ${result.success} cookies for ${profileId}, ${result.failed} failed`
            );
            if (result.failed > 0) {
              console.warn(
                `[IRIS] Cookies rejected by Chrome for ${profileId}:`,
                result.failedCookies.slice(0, 10)
              );
            }
          }
        } catch (error) {
          console.error(`[IRIS] Cookie injection failed for ${profileId}:`, error);
        }

        // Load the profile's assigned extensions before the first page load.
        try {
          const assignments = extensionsRepository
            .assignmentsForProfile(profileId)
            .filter((assignment) => assignment.enabled === 1);
          const extensions = assignments
            .map((assignment) => extensionsRepository.getById(assignment.extension_id))
            .filter((extension): extension is NonNullable<typeof extension> => Boolean(extension));
          if (extensions.length > 0) {
            const paths = await prepareExtensions(extensions);
            if (paths.length > 0) {
              const loaded = await this.loadExtensionsViaCdp(port, paths);
              console.log(
                `[IRIS] Loaded ${loaded} of ${paths.length} extensions for ${profileId}`
              );
            }
          }
        } catch (error) {
          console.error(`[IRIS] Extension loading failed for ${profileId}:`, error);
        }

        // Apply localStorage if present (from remote import)
        try {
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
          console.error(`[IRIS] localStorage setup failed for ${profileId}:`, error);
        }

        // Resume the tabs from the last close. A saved workspace wins over
        // the profile's start URL; a fresh profile has no saved tabs yet.
        const savedTabs = this.readSavedTabs(profileId);
        if (savedTabs.length > 0) {
          await this.restoreTabs(port, savedTabs, async () => {
            if (!activeScript) return;
            try {
              await this.fingerprintInjector.inject("127.0.0.1", port, activeScript, userAgentOverride, emulation);
            } catch (error) {
              console.warn(
                `[IRIS] Fingerprint injection before tab restore failed for ${profileId}:`,
                (error as Error).message
              );
            }
          });
          console.log(`[IRIS] Restored ${savedTabs.length} tab(s) for ${profileId}`);
        } else if (targetUrl) {
          await this.navigateViaCdp(port, targetUrl);
          console.log(`[IRIS] Navigated ${profileId} to ${targetUrl}`);
        }

        // Restored and newly opened tabs were not present during the first
        // injection pass. Sweep them now so they get the same fingerprint.
        if (activeScript) {
          try {
            await this.fingerprintInjector.inject("127.0.0.1", port, activeScript, userAgentOverride, emulation);
          } catch (error) {
            console.warn(`[IRIS] Fingerprint sweep after restore failed for ${profileId}:`, (error as Error).message);
          }
        }
      } catch (error) {
        console.error(`[IRIS] Error during launch setup for ${profileId}:`, error);
      }

      if (exited || this.instances.get(profileId) !== runningInstance) return;
      runningInstance.status = "running";
      this.emit("status", {
        profileId,
        status: "running",
        port,
        pid: runningInstance.pid
      } as InstanceStatusEvent);
    });


    childProcess.on("exit", (code, _signal) => {
      exited = true;
      runningInstance.status = code === 0 ? "stopped" : "crashed";
      this.closeProxyResources(runningInstance);
      const wasCurrent = this.instances.get(profileId) === runningInstance;
      if (wasCurrent) {
        void this.fingerprintInjector.release(port);
        this.releasePort(port);
        this.instances.delete(profileId);
      }
      if (wasCurrent) {
        this.emit("status", {
          profileId,
          status: runningInstance.status
        } as InstanceStatusEvent);
      }
    });

    childProcess.on("error", (error) => {
      exited = true;
      runningInstance.status = "crashed";
      this.closeProxyResources(runningInstance);
      if (this.instances.get(profileId) === runningInstance) {
        this.releasePort(port);
        this.instances.delete(profileId);
        this.emit("status", {
          profileId,
          status: "crashed"
        } as InstanceStatusEvent);
      }
      console.error(`Profile ${profileId} process error:`, error);
    });

    this.emit("status", {
      profileId,
      status: "starting",
      port,
      pid: runningInstance.pid
    } as InstanceStatusEvent);

    return runningInstance;
  }

  private waitForCdp(port: number, timeoutMs: number = 10000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;

    return new Promise((resolve) => {
      const retry = () => {
        if (Date.now() >= deadline) {
          resolve(false);
          return;
        }
        setTimeout(attempt, 250);
      };

      const attempt = () => {
        const req = http.get(
          { host: "127.0.0.1", port, path: "/json/version", timeout: 1000 },
          (res) => {
            res.resume();
            if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
              resolve(true);
            } else {
              retry();
            }
          }
        );
        req.on("error", retry);
        req.on("timeout", () => {
          req.destroy();
          retry();
        });
      };

      attempt();
    });
  }

  /** Engine version reported by the binary itself, before launch. */
  private getBinaryVersion(binaryPath: string): string | undefined {
    try {
      const output = execSync(`"${binaryPath}" --version`, {
        encoding: "utf8",
        timeout: 5000,
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"]
      });
      const match = /(\d+\.\d+\.\d+\.\d+)/.exec(output);
      return match ? match[1] : undefined;
    } catch {
      return undefined;
    }
  }

  /** Engine version from Chrome's own /json/version endpoint. */
  private async getEngineVersion(port: number): Promise<string | undefined> {
    try {
      const info = await this.getJson(port, "/json/version");
      const match = /Chrome\/([\d.]+)/.exec(info?.Browser || "");
      return match ? match[1] : undefined;
    } catch {
      return undefined;
    }
  }

  private getJson(port: number, requestPath: string): Promise<any> {
    return new Promise((resolve, reject) => {
      const request = http.get(
        { host: "127.0.0.1", port, path: requestPath, timeout: 3000 },
        (response) => {
          let body = "";
          response.on("data", (chunk) => (body += chunk));
          response.on("end", () => {
            try {
              resolve(JSON.parse(body));
            } catch (error) {
              reject(error);
            }
          });
        }
      );
      request.on("error", reject);
      request.on("timeout", () => request.destroy(new Error("CDP request timed out")));
    });
  }

  /**
   * Chrome 137+ ignores --load-extension in branded builds. The DevTools
   * Extensions domain loads an unpacked extension reliably when the browser
   * runs with --enable-unsafe-extension-debugging.
   */
  private async loadExtensionsViaCdp(port: number, paths: string[]): Promise<number> {
    const CDP = require("chrome-remote-interface");
    const version = await this.getJson(port, "/json/version");
    if (!version.webSocketDebuggerUrl) {
      throw new Error("Browser CDP endpoint is not available");
    }
    const browser = await CDP({ target: version.webSocketDebuggerUrl });
    let loaded = 0;
    try {
      if (!browser.Extensions || typeof browser.Extensions.loadUnpacked !== "function") {
        throw new Error("The Extensions DevTools domain is not available");
      }
      for (const extensionPath of paths) {
        try {
          const result = await browser.Extensions.loadUnpacked({ path: extensionPath });
          if (result && result.id) {
            loaded++;
            console.log(`[IRIS] Extension loaded: ${result.id} (${extensionPath})`);
          }
        } catch (error) {
          console.error(
            `[IRIS] Could not load extension at ${extensionPath}:`,
            (error as Error).message
          );
        }
      }
    } finally {
      await browser.close();
    }
    return loaded;
  }

  private async navigateViaCdp(port: number, url: string): Promise<void> {
    const CDP = require("chrome-remote-interface");
    const targets = await this.getJson(port, "/json/list");
    const page =
      targets.find((target: any) => target.type === "page" && target.url === "about:blank") ||
      targets.find((target: any) => target.type === "page");
    if (!page) {
      throw new Error("No page target available for navigation");
    }
    const client = await CDP({ port, target: page.id });
    try {
      await client.Page.enable();
      await client.Page.navigate({ url });
    } finally {
      await client.close();
    }
  }

  private async setupProxyAuth(port: number, proxy: Proxy): Promise<any> {
    const CDP = require("chrome-remote-interface");
    const client = await CDP({ port });

    await client.Fetch.enable({
      handleAuthRequests: true,
      patterns: [{ urlPattern: "*" }]
    });

    client.Fetch.requestPaused(({ requestId }: any) => {
      client.Fetch.continueRequest({ requestId }).catch(() => {});
    });

    client.Fetch.authRequired(({ requestId, authChallenge }: any) => {
      const isProxy = authChallenge?.source === "Proxy";
      client.Fetch.continueWithAuth({
        requestId,
        authChallengeResponse: {
          response: isProxy ? "ProvideCredentials" : "Default",
          username: isProxy ? proxy.username : undefined,
          password: isProxy ? proxy.password : undefined
        }
      }).catch(() => {});
    });

    console.log(`[IRIS] Proxy auth configured for ${proxy.host}:${proxy.port}`);
    return client;
  }

  private async applyLocalStorageViaCDP(port: number, localStorageData: any[]): Promise<void> {
    try {
      const CDP = require("chrome-remote-interface");
      const client = await CDP({ port });

      // Group by origin
      const byOrigin = new Map<string, Record<string, any>>();
      for (const item of localStorageData) {
        if (!item || !item.origin) continue;
        if (!byOrigin.has(item.origin)) {
          byOrigin.set(item.origin, {});
        }
        if (item.data && typeof item.data === "object") {
          Object.assign(byOrigin.get(item.origin)!, item.data);
        }
      }
      if (byOrigin.size === 0) {
        await client.close().catch(() => {});
        return;
      }

      // One script for every origin, guarded by location.origin and installed
      // on every page target. Without the guard, each origin's keys were
      // written into every other site's localStorage.
      const serialized = JSON.stringify(Object.fromEntries(byOrigin.entries()));
      const script = `
        (function() {
          try {
            var all = ${serialized};
            var data = all[location.origin];
            if (!data) return;
            Object.keys(data).forEach(function(key) {
              if (localStorage.getItem(key) === null) {
                localStorage.setItem(key, data[key]);
              }
            });
          } catch (e) {}
        })();
      `;

      try {
        await client.Page.enable();
        await client.Page.addScriptToEvaluateOnNewDocument({ source: script });
      } catch {
        // The default target may not support page scripts; per-target below still runs.
      }
      await client.close().catch(() => {});

      const targets = await this.getJson(port, "/json/list").catch(() => []);
      for (const target of targets || []) {
        if (target?.type !== "page" || !target.webSocketDebuggerUrl) continue;
        let targetClient: any;
        try {
          targetClient = await CDP({ target: target.webSocketDebuggerUrl });
          await targetClient.Page.enable();
          await targetClient.Page.addScriptToEvaluateOnNewDocument({ source: script });
          try {
            await targetClient.Runtime.evaluate({ expression: script, awaitPromise: false });
          } catch {
            // Different origin or the document is not ready yet.
          }
        } catch {
          // Some internal pages reject injection; continue with the rest.
        } finally {
          if (targetClient) await targetClient.close().catch(() => {});
        }
      }
    } catch (error) {
      console.error(`[IRIS] Failed to apply localStorage:`, error);
    }
  }

  private closeProxyResources(instance: RunningInstance): void {
    try {
      instance.relay?.close();
    } catch {
      // Already closed.
    }
    instance.relay = undefined;
    try {
      instance.proxyAuthClient?.close();
    } catch {
      // Already closed.
    }
    instance.proxyAuthClient = undefined;
  }

  private forceKill(instance: RunningInstance): void {
    this.closeProxyResources(instance);
    try {
      if (process.platform === "win32") {
        spawn("taskkill", ["/PID", String(instance.pid), "/T", "/F"], { stdio: "ignore" });
      } else {
        process.kill(instance.pid, "SIGKILL");
      }
    } catch {
      // Already dead.
    }
  }

  /**
   * Copy the browser's live cookie jar back into the profile database.
   * Google rotates __Secure-1PSIDTS while the profile runs; without this the
   * database keeps the original import snapshot and every export/clone would
   * hand out stale tokens.
   */
  private async syncCookies(profileId: string, port: number): Promise<void> {
    try {
      const CDP = require("chrome-remote-interface");
      const client = await CDP({ port });
      try {
        await client.Network.enable();
        const { cookies } = await client.Network.getAllCookies();
        const parsed = (cookies || []).map((cookie: any) => ({
          domain: cookie.domain,
          name: cookie.name,
          value: cookie.value ?? "",
          path: cookie.path || "/",
          expires: cookie.expires && cookie.expires > 0 ? Math.floor(cookie.expires * 1000) : undefined,
          httpOnly: !!cookie.httpOnly,
          secure: !!cookie.secure,
          sameSite:
            cookie.sameSite === "Strict"
              ? ("strict" as const)
              : cookie.sameSite === "None"
                ? ("none" as const)
                : ("lax" as const)
        }));
        if (parsed.length > 0) {
          cookiesRepository.batchUpsert(profileId, parsed, "overwrite");
        }
      } finally {
        await client.close();
      }
    } catch {
      // The browser may already be gone; the previous snapshot stays.
    }
  }

  /** Ask Chrome to close itself so cookies and the tab session flush to disk. */
  private closeViaCdp(port: number): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (value: boolean) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      const timer = setTimeout(() => finish(false), 3000);
      void (async () => {
        try {
          const CDP = require("chrome-remote-interface");
          const client = await CDP({ port });
          await client.Browser.close().catch(() => {});
          await client.close().catch(() => {});
          clearTimeout(timer);
          finish(true);
        } catch {
          clearTimeout(timer);
          finish(false);
        }
      })();
    });
  }

  stop(profileId: string): boolean {
    const instance = this.instances.get(profileId);
    if (!instance) {
      return false;
    }

    try {
      // Save the open tabs first, then let Chrome flush cookies and close
      // itself cleanly. The next launch reopens exactly this workspace.
      void (async () => {
        try {
          const tabs = await this.captureTabs(instance.port);
          this.saveTabs(profileId, tabs);
        } catch {
          // Keep the previous saved session if the browser is unresponsive.
        }
        // Persist rotated session tokens before Chrome shuts down.
        await this.syncCookies(profileId, instance.port);
        const closed = await this.closeViaCdp(instance.port);
        if (!closed && this.instances.get(profileId) === instance) {
          this.forceKill(instance);
        }
      })();

      // Hard fallback if Chrome ignores the close request. Only kill this
      // exact instance: a quick relaunch replaces the map entry.
      setTimeout(() => {
        if (this.instances.get(profileId) === instance) {
          this.forceKill(instance);
        }
      }, 6000);

      return true;
    } catch (error) {
      console.error(`Failed to stop profile ${profileId}:`, error);
      this.forceKill(instance);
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
