import { ipcMain, BrowserWindow } from "electron";
import * as repositories from "./db/repositories";
import { BrowserService } from "./browser";
import { FingerprintGenerator, ConsistencyEngine, FingerprintVerifier } from "./fingerprint";
import { ProxyService } from "./proxy";
import type { IpcApi } from "../shared/ipc";

const browserService = new BrowserService();
const fingerprintGenerator = new FingerprintGenerator();
const consistencyEngine = new ConsistencyEngine();
const fingerprintVerifier = new FingerprintVerifier();
const proxyService = new ProxyService();

export function registerIpcHandlers(): void {
  // Profiles
  ipcMain.handle("profiles:list", async (_, archived?: boolean) => repositories.profilesRepository.list(archived));
  ipcMain.handle("profiles:getById", async (_, id: string) => repositories.profilesRepository.getById(id));
  ipcMain.handle("profiles:create", async (_, data) => repositories.profilesRepository.create(data));
  ipcMain.handle("profiles:update", async (_, id: string, data) => repositories.profilesRepository.update(id, data));
  ipcMain.handle("profiles:softDelete", async (_, id: string) => repositories.profilesRepository.softDelete(id));
  ipcMain.handle("profiles:restore", async (_, id: string) => repositories.profilesRepository.restore(id));
  ipcMain.handle("profiles:purge", async (_, id: string) => repositories.profilesRepository.purge(id));
  ipcMain.handle("profiles:updateLastLaunched", async (_, id: string) => repositories.profilesRepository.updateLastLaunched(id));
  ipcMain.handle("profiles:updateStatus", async (_, id: string, status) => repositories.profilesRepository.updateStatus(id, status));
  ipcMain.handle("profiles:addTag", async (_, profileId: string, tagId: string) => repositories.profilesRepository.addTag(profileId, tagId));
  ipcMain.handle("profiles:removeTag", async (_, profileId: string, tagId: string) => repositories.profilesRepository.removeTag(profileId, tagId));
  ipcMain.handle("profiles:getTags", async (_, profileId: string) => repositories.profilesRepository.getTags(profileId));

  // Fingerprint
  ipcMain.handle("fingerprint:getPresets", async () => fingerprintGenerator.getPresets());
  ipcMain.handle("fingerprint:generate", async (_, mode, presetId, manualFingerprint) => {
    return fingerprintGenerator.generate(mode, presetId, manualFingerprint);
  });
  ipcMain.handle("fingerprint:validate", async (_, fingerprint) => {
    return consistencyEngine.validateFingerprint(fingerprint);
  });
  ipcMain.handle("fingerprint:verify", async (_, fingerprintMode, fingerprintPresetId, manualFingerprint, headless) => {
    return fingerprintVerifier.verifyProfile(fingerprintMode, fingerprintPresetId, manualFingerprint, headless);
  });

  // Folders
  ipcMain.handle("folders:list", async () => repositories.foldersRepository.list());
  ipcMain.handle("folders:getById", async (_, id: string) => repositories.foldersRepository.getById(id));
  ipcMain.handle("folders:create", async (_, data) => repositories.foldersRepository.create(data));
  ipcMain.handle("folders:update", async (_, id: string, data) => repositories.foldersRepository.update(id, data));
  ipcMain.handle("folders:delete", async (_, id: string) => repositories.foldersRepository.delete(id));

  // Tags
  ipcMain.handle("tags:list", async () => repositories.tagsRepository.list());
  ipcMain.handle("tags:getById", async (_, id: string) => repositories.tagsRepository.getById(id));
  ipcMain.handle("tags:create", async (_, data) => repositories.tagsRepository.create(data));
  ipcMain.handle("tags:update", async (_, id: string, data) => repositories.tagsRepository.update(id, data));
  ipcMain.handle("tags:delete", async (_, id: string) => repositories.tagsRepository.delete(id));

  // Proxies
  ipcMain.handle("proxies:list", async () => repositories.proxiesRepository.list());
  ipcMain.handle("proxies:getById", async (_, id: string) => repositories.proxiesRepository.getById(id));
  ipcMain.handle("proxies:create", async (_, data) => repositories.proxiesRepository.create(data));
  ipcMain.handle("proxies:update", async (_, id: string, data) => repositories.proxiesRepository.update(id, data));
  ipcMain.handle("proxies:delete", async (_, id: string) => repositories.proxiesRepository.delete(id));
  ipcMain.handle("proxies:check", async (_, id: string) => {
    const proxy = repositories.proxiesRepository.getById(id);
    if (!proxy) throw new Error("Proxy not found");
    const result = await proxyService.checkProxy(proxy);
    repositories.proxiesRepository.updateStatus(id, result.success ? "working" : "not_working");
    return result;
  });
  ipcMain.handle("proxies:checkAll", async () => {
    const proxies = repositories.proxiesRepository.list();
    const results = await Promise.all(
      proxies.map(async (proxy) => {
        const result = await proxyService.checkProxy(proxy);
        repositories.proxiesRepository.updateStatus(proxy.id, result.success ? "working" : "not_working");
        return result;
      })
    );
    return results;
  });
  ipcMain.handle("proxies:importFromText", async (_, text: string, format: "url" | "csv") => {
    const lines = text.split("\n").filter((line: string) => line.trim());
    const proxies = [];
    for (const line of lines) {
      const data = format === "url" 
        ? proxyService.parseProxyLine(line)
        : proxyService.parseCSVLine(line);
      if (data) {
        const proxy = repositories.proxiesRepository.create(data);
        proxies.push(proxy);
      }
    }
    return proxies;
  });

  // Log
  ipcMain.handle("log:list", async (_, limit?: number) => repositories.logRepository.list(limit));
  ipcMain.handle("log:listByProfile", async (_, profileId: string, limit?: number) => repositories.logRepository.listByProfile(profileId, limit));
  ipcMain.handle("log:add", async (_, profileId: string | null, action: string, detail?: string) => repositories.logRepository.add(profileId, action, detail));
  ipcMain.handle("log:clear", async () => repositories.logRepository.clear());
  ipcMain.handle("log:clearBefore", async (_, before: number) => repositories.logRepository.clearBefore(before));

  // Browser
  ipcMain.handle("browser:launch", async (_, profileId, fingerprintMode, fingerprintPresetId, manualFingerprint, startUrl, overrideValidation, proxyId) => {
    if (!overrideValidation) {
      const fingerprint = fingerprintGenerator.generate(fingerprintMode, fingerprintPresetId, manualFingerprint);
      const issues = consistencyEngine.validateFingerprint(fingerprint);
      const errors = issues.filter((i) => i.severity === "error");
      if (errors.length > 0) {
        throw new Error(`Fingerprint validation failed: ${errors.map(e => e.message).join("; ")}`);
      }
    }

    let proxy = undefined;
    if (proxyId) {
      proxy = repositories.proxiesRepository.getById(proxyId);
    }

    return browserService.launch(profileId, fingerprintMode, fingerprintPresetId, manualFingerprint, startUrl, proxy);
  });

  ipcMain.handle("browser:stop", async (_, profileId: string) => {
    return browserService.stop(profileId);
  });

  ipcMain.handle("browser:getInstance", async (_, profileId: string) => {
    return browserService.getInstance(profileId);
  });

  ipcMain.handle("browser:getAllInstances", async () => {
    return browserService.getAllInstances();
  });

  ipcMain.handle("browser:stopAll", async () => {
    browserService.stopAll();
  });

  const statusListeners = new Set<any>();

  const handleStatus = (event: any) => {
    for (const wc of statusListeners) {
      if (wc && !wc.isDestroyed()) {
        wc.send("browser:status", event);
      }
    }
  };

  browserService.on("status", handleStatus);

  ipcMain.on("browser:subscribeStatus", (event) => {
    statusListeners.add(event.sender);
    event.sender.on("destroyed", () => {
      statusListeners.delete(event.sender);
    });
  });

  ipcMain.on("browser:unsubscribeStatus", (event) => {
    statusListeners.delete(event.sender);
  });
}

export function stopAllBrowsers(): void {
  const { BrowserService } = require("./browser");
  const service = new BrowserService();
  service.stopAll();
}
