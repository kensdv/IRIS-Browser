import { ipcMain, BrowserWindow, dialog, app } from "electron";
import fs from "fs";
import path from "path";
import * as repositories from "./db/repositories";
import { BrowserService } from "./browser";
import { FingerprintGenerator, ConsistencyEngine, FingerprintVerifier } from "./fingerprint";
import { ProxyService } from "./proxy";
import { CookieParser } from "./cookies";
import { CookieLogImporter } from "./cookies/cookieLogImport";
import { BundleService } from "./bundles";
import {
  BrowserDataService,
  removeProfileChromeData
} from "./browserData/browserDataService";
import { IrisportService } from "./irisport";
import { EgressService } from "./egress";
import { HealthScoreService } from "./health";
import { DiscoveryService } from "./discovery";
import { CookieRobot } from "./robot/cookieRobot";
import {
  WalletVaultService,
  pickReplacementZip,
  replaceAndLaunch,
  replacementStates
} from "./wallets";
import { typeText } from "./human/humanPaste";
import { getAuthService } from "./auth/authService";
import { rememberRunningProfile, forgetRunningProfile, clearRememberedProfiles } from "./sessionState";
import type { IpcApi } from "../shared/ipc";

let _browserService: BrowserService | null = null;
let _fingerprintGenerator: FingerprintGenerator | null = null;
let _consistencyEngine: ConsistencyEngine | null = null;
let _fingerprintVerifier: FingerprintVerifier | null = null;
let _proxyService: ProxyService | null = null;
let _cookieParser: CookieParser | null = null;
let _bundleService: BundleService | null = null;
let _browserDataService: BrowserDataService | null = null;
let _cookieRobot: CookieRobot | null = null;
let _cookieLogImporter: CookieLogImporter | null = null;
let _walletVaultService: WalletVaultService | null = null;

export function getBrowserService(): BrowserService {
  if (!_browserService) _browserService = new BrowserService();
  return _browserService;
}

// RunningInstance holds a ChildProcess which cannot be structured-cloned across
// the Electron IPC boundary, so strip it before returning to the renderer.
function toSerializableInstance(instance: any) {
  if (!instance) return instance;
  return {
    profileId: instance.profileId,
    pid: instance.pid,
    port: instance.port,
    startedAt: instance.startedAt,
    status: instance.status,
    proxy: instance.proxy
  };
}

function getWalletVaultService(): WalletVaultService {
  if (!_walletVaultService) {
    _walletVaultService = new WalletVaultService((profileId) =>
      getBrowserService().getInstance(profileId)
    );
  }
  return _walletVaultService;
}

function getFingerprintGenerator(): FingerprintGenerator {
  if (!_fingerprintGenerator) _fingerprintGenerator = new FingerprintGenerator();
  return _fingerprintGenerator;
}

function getConsistencyEngine(): ConsistencyEngine {
  if (!_consistencyEngine) _consistencyEngine = new ConsistencyEngine();
  return _consistencyEngine;
}

function getFingerprintVerifier(): FingerprintVerifier {
  if (!_fingerprintVerifier) _fingerprintVerifier = new FingerprintVerifier();
  return _fingerprintVerifier;
}

function getProxyService(): ProxyService {
  if (!_proxyService) _proxyService = new ProxyService();
  return _proxyService;
}

function getCookieParser(): CookieParser {
  if (!_cookieParser) _cookieParser = new CookieParser();
  return _cookieParser;
}

function getCookieLogImporter(): CookieLogImporter {
  if (!_cookieLogImporter) _cookieLogImporter = new CookieLogImporter();
  return _cookieLogImporter;
}

function getBundleService(): BundleService {
  if (!_bundleService) _bundleService = new BundleService();
  return _bundleService;
}

function getBrowserDataService(): BrowserDataService {
  if (!_browserDataService) _browserDataService = new BrowserDataService();
  return _browserDataService;
}

function getCookieRobot(): CookieRobot {
  if (!_cookieRobot) _cookieRobot = new CookieRobot();
  return _cookieRobot;
}

function normalizeProxyPayload<T extends { type?: string; host?: string; port?: number }>(data: T): T {
  if (!data || typeof data !== "object") return data;
  const type = String(data.type || "").toLowerCase();
  const host = String(data.host || "").trim();
  const port = Number(data.port);
  const schemeMatch = host.match(/^(socks5|socks4|socks|http|https|ssh):\/\/(.+)$/i);
  if (schemeMatch) {
    data.host = schemeMatch[2];
    if (!data.type) (data as any).type = schemeMatch[1] === "socks" ? "socks5" : schemeMatch[1];
  }
  if (!type || !/^\d+$/.test(String(data.port ?? ""))) {
    const raw = String(data.host || "");
    const match = raw.match(/^(.+?):(\d{1,5})$/);
    if (match) {
      data.host = match[1];
      (data as any).port = Number(match[2]);
    }
  }
  if (!data.type) (data as any).type = "http";
  if (!Number.isFinite(Number(data.port))) (data as any).port = port;
  return data;
}

function uniqueFolderName(base: string): string {
  const used = new Set(repositories.foldersRepository.list().map((folder) => folder.name.toLowerCase()));
  const name = base.trim() || "Imported group";
  let candidate = name;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) {
    candidate = `${name} (${suffix++})`;
  }
  return candidate;
}

/** Build a profile from a bundle manifest, keeping every exported field. */
function profileFieldsFromManifest(manifest: any, folderId?: string | null) {
  const data = manifest?.profile || {};
  return {
    name: data.name || "Imported profile",
    note: data.note,
    start_url: data.startUrl,
    folder_id: folderId || undefined,
    fingerprint_mode: (manifest?.fingerprint ? "manual" : "preset") as "manual" | "preset",
    fingerprint_json: manifest?.fingerprint ? JSON.stringify(manifest.fingerprint) : undefined,
    start_urls_json: data.startUrls ? JSON.stringify(data.startUrls) : undefined,
    bookmarks_json: data.bookmarks ? JSON.stringify(data.bookmarks) : undefined,
    storage_json: data.storage ? JSON.stringify(data.storage) : undefined,
    extensions_json: data.extensions ? JSON.stringify(data.extensions) : undefined,
    icon: data.icon,
    flags: data.flags,
    source_browser: data.sourceBrowser,
    source_os: data.sourceOs,
    imported_at: Date.now()
  };
}

/** Bundle/group manifests store extension ids in profile.extensions; mirror them into
 * extension_assignments so ProcessManager actually loads them on launch. */
function assignManifestExtensions(profileId: string, manifest: any): void {
  const extensions = manifest?.profile?.extensions;
  if (!Array.isArray(extensions) || extensions.length === 0) return;
  const ids = extensions
    .map((item: any) => (typeof item === "string" ? item : item?.id))
    .filter((id: unknown): id is string => typeof id === "string" && id.length > 0);
  if (ids.length === 0) return;
  const existing = new Set(
    repositories.extensionsRepository.list().map((extension) => extension.id)
  );
  const valid = ids.filter((id) => existing.has(id));
  if (valid.length > 0) {
    repositories.extensionsRepository.setAssignments(profileId, Array.from(new Set(valid)));
  }
}

function applyManifestProxy(profileId: string, manifest: any): void {
  const proxy = manifest?.proxy;
  if (!proxy) return;
  const created = repositories.proxiesRepository.create({
    label: proxy.label || `${proxy.host}:${proxy.port}`,
    type: proxy.type,
    host: proxy.host,
    port: proxy.port,
    username: proxy.username,
    password: proxy.password
  });
  repositories.profilesRepository.update(profileId, { proxy_id: created.id });
}

function normalizeSameSite(value: unknown): "strict" | "lax" | "none" {
  const normalized = String(value ?? "").toLowerCase();
  if (normalized === "strict") return "strict";
  if (normalized === "none") return "none";
  return "lax";
}

function toCdpSameSite(value: unknown): "Strict" | "Lax" | "None" {
  const normalized = String(value ?? "").toLowerCase();
  if (normalized === "strict") return "Strict";
  if (normalized === "none") return "None";
  return "Lax";
}

export function runStartupTasks(): void {
  // Nothing is auto-launched on startup; clear statuses left by a crash so
  // every profile shows its Start button.
  repositories.profilesRepository.resetRunningStatuses();
  // Purging thousands of trash rows and removing their directories can take
  // a while on large workspaces. Do it after the window is interactive.
  setTimeout(() => {
    void (async () => {
      try {
        const expiredIds = repositories.profilesRepository
          .list(true)
          .filter((profile) => (profile.deleted_at ?? profile.updated_at) < Date.now() - 72 * 60 * 60 * 1000)
          .map((profile) => profile.id);
        const purged = repositories.profilesRepository.autoPurgeOld(72);
        if (purged > 0) {
          console.log(`[IRIS] Auto-purged ${purged} profiles older than 72 hours from trash`);
        }
        for (const id of expiredIds) {
          try {
            await fs.promises.rm(
              path.join(app.getPath("userData"), "profiles", id),
              { recursive: true, force: true }
            );
          } catch {
            // Best effort; a locked folder can be removed on a later run.
          }
        }
      } catch (error) {
        console.warn("[IRIS] Startup cleanup failed:", (error as Error).message);
      }
    })();
  }, 1500);
}

export function registerIpcHandlers(): void {
  // Authentication / cloud account
  ipcMain.handle("auth:status", async () => getAuthService().status());
  ipcMain.handle("auth:signUp", async (_, payload) => getAuthService().signUp(payload));
  ipcMain.handle("auth:signIn", async (_, payload) => getAuthService().signIn(payload));
  ipcMain.handle("auth:signInLicense", async (_, payload) => getAuthService().signInLicense(payload));
  ipcMain.handle("auth:getSession", async () => getAuthService().getSession());
  ipcMain.handle("auth:signOut", async () => getAuthService().signOut());
  ipcMain.handle("auth:heartbeat", async () => getAuthService().heartbeat());
  ipcMain.handle("auth:listDevices", async () => getAuthService().listDevices());
  ipcMain.handle("auth:revokeDevice", async (_, id: string) => getAuthService().revokeDevice(id));
  ipcMain.handle("auth:totpSetup", async () => getAuthService().totpSetup());
  ipcMain.handle("auth:totpEnable", async (_, code: string) => getAuthService().totpEnable(code));
  ipcMain.handle("auth:totpDisable", async (_, code: string) => getAuthService().totpDisable(code));

  ipcMain.handle("browser:syncAction", async (_, profileIds: string[], action: any) => {
    const ids = Array.isArray(profileIds) ? profileIds : [];
    const instances = getBrowserService()
      .getAllInstances()
      .filter((instance) => ids.includes(instance.profileId) && instance.status !== "crashed");
    const errors: { profileId: string; error: string }[] = [];
    let ok = 0;
    const CDP = require("chrome-remote-interface");
    for (const instance of instances) {
      let client: any;
      try {
        client = await CDP({ port: instance.port });
        if (action?.type === "navigate") {
          const url = String(action.url || "").trim();
          if (!url) throw new Error("URL is required");
          await client.Page.navigate({ url });
        } else if (action?.type === "reload") {
          await client.Page.reload();
        } else if (action?.type === "click") {
          const selector = String(action.selector || "").trim();
          if (!selector) throw new Error("Selector is required");
          const res = await client.Runtime.evaluate({
            expression: `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`,
            returnByValue: true
          });
          if (res?.result?.value === false) throw new Error("Element not found");
        } else if (action?.type === "type") {
          const selector = String(action.selector || "").trim();
          const text = String(action.text ?? "");
          if (!selector) throw new Error("Selector is required");
          const res = await client.Runtime.evaluate({
            expression: `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.focus(); if ('value' in el) { el.value = ${JSON.stringify(text)}; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); } else { el.textContent = ${JSON.stringify(text)}; } return true; })()`,
            returnByValue: true
          });
          if (res?.result?.value === false) throw new Error("Element not found");
        } else if (action?.type === "scroll") {
          const amount = Number(action.amount || 600);
          await client.Runtime.evaluate({ expression: `window.scrollBy(0, ${amount})` });
        } else {
          throw new Error("Unsupported action");
        }
        ok++;
      } catch (error) {
        errors.push({ profileId: instance.profileId, error: (error as Error).message });
      } finally {
        if (client) await client.close().catch(() => {});
      }
    }
    repositories.logRepository.add(
      null,
      "action_sync",
      `Action ${action?.type || "sync"} applied to ${ok}/${instances.length} running profile(s)`
    );
    return { ok, total: instances.length, errors };
  });

  // Profiles
  ipcMain.handle("profiles:list", async (_, archived?: boolean) => repositories.profilesRepository.list(archived));
  ipcMain.handle("profiles:search", async (_, query: string, archived?: boolean) => repositories.profilesRepository.search(query, archived));
  ipcMain.handle("profiles:sortBy", async (_, sortBy: "name" | "created" | "last_launched" | "status", order: "asc" | "desc", archived?: boolean) => repositories.profilesRepository.sortBy(sortBy, order, archived));
  ipcMain.handle("profiles:filterByFolder", async (_, folderId: string | null, archived?: boolean) => repositories.profilesRepository.filterByFolder(folderId, archived));
  ipcMain.handle("profiles:filterByTags", async (_, tagIds: string[], archived?: boolean) => repositories.profilesRepository.filterByTags(tagIds, archived));
  ipcMain.handle("profiles:getById", async (_, id: string) => repositories.profilesRepository.getById(id));
  ipcMain.handle("profiles:create", async (_, data) => {
    const profile = repositories.profilesRepository.create(data);
    repositories.logRepository.add(profile.id, "profile_created", `Created profile: ${data.name}`);
    return profile;
  });
  ipcMain.handle("profiles:update", async (_, id: string, data) => {
    normalizeProxyPayload(data);
    return repositories.profilesRepository.update(id, data);
  });
  ipcMain.handle("profiles:softDelete", async (_, id: string) => {
    repositories.profilesRepository.softDelete(id);
    repositories.logRepository.add(id, "profile_deleted", "Profile moved to trash");
  });
  ipcMain.handle("profiles:restore", async (_, id: string) => {
    repositories.profilesRepository.restore(id);
    repositories.logRepository.add(id, "profile_restored", "Profile restored from trash");
  });
  ipcMain.handle("profiles:purge", async (_, id: string) => {
    const profile = repositories.profilesRepository.getById(id);
    if (getBrowserService().getInstance(id)) {
      getBrowserService().stop(id);
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    repositories.logRepository.add(null, "profile_purged", `Profile permanently deleted: ${profile?.name || id}`);
    repositories.profilesRepository.purge(id);
    removeProfileChromeData(id);
  });
  ipcMain.handle("profiles:updateLastLaunched", async (_, id: string) => repositories.profilesRepository.updateLastLaunched(id));
  ipcMain.handle("profiles:updateStatus", async (_, id: string, status) => repositories.profilesRepository.updateStatus(id, status));
  ipcMain.handle("profiles:addTag", async (_, profileId: string, tagId: string) => repositories.profilesRepository.addTag(profileId, tagId));
  ipcMain.handle("profiles:removeTag", async (_, profileId: string, tagId: string) => repositories.profilesRepository.removeTag(profileId, tagId));
  ipcMain.handle("profiles:getTags", async (_, profileId: string) => repositories.profilesRepository.getTags(profileId));
  ipcMain.handle("profiles:moveToFolder", async (_, profileId: string, folderId: string | null) => repositories.profilesRepository.moveToFolder(profileId, folderId));
  ipcMain.handle("profiles:batchMoveToFolder", async (_, profileIds: string[], folderId: string | null) => {
    repositories.profilesRepository.batchMoveToFolder(profileIds, folderId);
    repositories.logRepository.add(null, "profiles_moved", `Moved ${profileIds.length} profiles to folder`);
  });
  ipcMain.handle("profiles:batchAddTag", async (_, profileIds: string[], tagId: string) => {
    repositories.profilesRepository.batchAddTag(profileIds, tagId);
    repositories.logRepository.add(null, "profiles_tagged", `Added tag to ${profileIds.length} profiles`);
  });
  ipcMain.handle("profiles:batchRemoveTag", async (_, profileIds: string[], tagId: string) => repositories.profilesRepository.batchRemoveTag(profileIds, tagId));
  ipcMain.handle("profiles:batchSoftDelete", async (_, profileIds: string[]) => {
    repositories.profilesRepository.batchSoftDelete(profileIds);
    repositories.logRepository.add(null, "profiles_deleted", `Moved ${profileIds.length} profiles to trash`);
  });
  ipcMain.handle("profiles:batchPurge", async (_, profileIds: string[]) => {
    for (const id of profileIds) {
      if (getBrowserService().getInstance(id)) getBrowserService().stop(id);
    }
    repositories.profilesRepository.batchPurge(profileIds);
    for (const id of profileIds) removeProfileChromeData(id);
    repositories.logRepository.add(null, "profiles_purged", `Permanently deleted ${profileIds.length} profiles`);
  });
  ipcMain.handle("profiles:batchCreate", async (_, data: any[], tagIds?: string[][]) => {
    const created = data.map((item, index) => {
      const profile = repositories.profilesRepository.create(item);
      for (const tagId of tagIds?.[index] || []) {
        repositories.profilesRepository.addTag(profile.id, tagId);
      }
      return profile;
    });
    repositories.logRepository.add(null, "profiles_created", `Bulk-created ${created.length} profiles`);
    return created;
  });
  ipcMain.handle("profiles:clone", async (_, id: string, count?: number) => {
    const clones = repositories.profilesRepository.clone(id, count || 1);
    repositories.logRepository.add(id, "profile_cloned", `Cloned profile ${clones.length} time(s)`);
    return clones;
  });
  ipcMain.handle("profiles:getTaskCounts", async () => repositories.tasksRepository.countsByProfile());

  // Fingerprint
  ipcMain.handle("fingerprint:getPresets", async () => getFingerprintGenerator().getPresets());
  ipcMain.handle("fingerprint:generate", async (_, mode, presetId, manualFingerprint, geo) => {
    return getFingerprintGenerator().generate(mode, presetId, manualFingerprint, geo);
  });
  ipcMain.handle("fingerprint:validate", async (_, fingerprint) => {
    return getConsistencyEngine().validateFingerprint(fingerprint);
  });
  ipcMain.handle("fingerprint:verify", async (_, fingerprintMode, fingerprintPresetId, manualFingerprint, headless) => {
    return getFingerprintVerifier().verifyProfile(fingerprintMode, fingerprintPresetId, manualFingerprint, headless);
  });

  // Folders
  ipcMain.handle("folders:list", async () => repositories.foldersRepository.list());
  ipcMain.handle("folders:getById", async (_, id: string) => repositories.foldersRepository.getById(id));
  ipcMain.handle("folders:create", async (_, data) => repositories.foldersRepository.create(data));
  ipcMain.handle("folders:update", async (_, id: string, data) => repositories.foldersRepository.update(id, data));
  ipcMain.handle("folders:delete", async (_, id: string) => repositories.foldersRepository.delete(id));
  ipcMain.handle("folders:reorder", async (_, folderIds: string[]) => repositories.foldersRepository.reorder(folderIds));

  // Tags
  ipcMain.handle("tags:list", async () => repositories.tagsRepository.list());
  ipcMain.handle("tags:getById", async (_, id: string) => repositories.tagsRepository.getById(id));
  ipcMain.handle("tags:create", async (_, data) => {
    const tag = repositories.tagsRepository.create(data);
    repositories.logRepository.add(null, "tag_created", `Created tag: ${data.name}`);
    return tag;
  });
  ipcMain.handle("tags:update", async (_, id: string, data) => repositories.tagsRepository.update(id, data));
  ipcMain.handle("tags:delete", async (_, id: string) => {
    repositories.tagsRepository.delete(id);
    repositories.logRepository.add(null, "tag_deleted", `Deleted tag: ${id}`);
  });
  ipcMain.handle("tags:getUsage", async (_, id: string) => repositories.tagsRepository.getUsage(id));

  // Proxies
  ipcMain.handle("proxies:list", async () => repositories.proxiesRepository.list());
  ipcMain.handle("proxies:getById", async (_, id: string) => repositories.proxiesRepository.getById(id));
  ipcMain.handle("proxies:create", async (_, data) => {
    const proxy = repositories.proxiesRepository.create(data);
    repositories.logRepository.add(null, "proxy_added", `Added proxy: ${data.label}`);
    return proxy;
  });
  ipcMain.handle("proxies:update", async (_, id: string, data) => repositories.proxiesRepository.update(id, data));
  ipcMain.handle("proxies:delete", async (_, id: string) => {
    repositories.proxiesRepository.delete(id);
    repositories.logRepository.add(null, "proxy_deleted", `Deleted proxy: ${id}`);
  });
  ipcMain.handle("proxies:check", async (_, id: string) => {
    const proxy = repositories.proxiesRepository.getById(id);
    if (!proxy) throw new Error("Proxy not found");
    const result = await getProxyService().checkProxy(proxy);
    repositories.proxiesRepository.updateStatus(id, result.success ? "working" : "not_working");
    if (result.success) {
      repositories.proxiesRepository.updateGeo(id, {
        ip: result.ip,
        country: result.country,
        country_code: result.country_code,
        city: result.city,
        isp: result.isp,
        connection_type: result.connection_type,
        timezone: result.timezone,
        network_fingerprint: result.network_fingerprint,
        udp: result.udp ? 1 : 0
      });
    }
    return result;
  });
  ipcMain.handle("proxies:checkAll", async () => {
    const proxies = repositories.proxiesRepository.list();
    const results = await Promise.all(
      proxies.map(async (proxy) => {
        const result = await getProxyService().checkProxy(proxy);
        repositories.proxiesRepository.updateStatus(proxy.id, result.success ? "working" : "not_working");
        if (result.success) {
          repositories.proxiesRepository.updateGeo(proxy.id, {
            ip: result.ip,
            country: result.country,
            country_code: result.country_code,
            city: result.city,
            isp: result.isp,
            connection_type: result.connection_type,
            timezone: result.timezone,
            network_fingerprint: result.network_fingerprint,
            udp: result.udp ? 1 : 0
          });
        }
        return result;
      })
    );
    return results;
  });
  ipcMain.handle("proxies:importFromText", async (_, text: string, format: "url" | "csv") => {
    const lines = text.split(/\r?\n/).filter((line: string) => line.trim());
    const proxies = [];
    for (const line of lines) {
      let data = format === "url"
        ? getProxyService().parseProxyLine(line)
        : getProxyService().parseCSVLine(line);
      // Be forgiving: a buyer paste may mix "user:pass@host:port" lines or use
      // the other format than the one selected in the dialog.
      if (!data) {
        data = format === "url"
          ? getProxyService().parseCSVLine(line)
          : getProxyService().parseProxyLine(line);
      }
      if (!data && line.includes(":") && !line.includes(",")) {
        const schemeLine = /^[a-z][a-z0-9+.-]*:\/\//i.test(line.trim()) ? line.trim() : `http://${line.trim()}`;
        data = getProxyService().parseProxyLine(schemeLine);
      }
      if (data) {
        const proxy = repositories.proxiesRepository.create(data);
        proxies.push(proxy);
      }
    }
    repositories.logRepository.add(null, "proxies_imported", `Imported ${proxies.length} proxies from text`);
    return proxies;
  });

  // Cookies
  ipcMain.handle("cookies:list", async (_, profileId: string) => repositories.cookiesRepository.list(profileId));
  ipcMain.handle("cookies:search", async (_, profileId: string, query: string) => repositories.cookiesRepository.search(profileId, query));
  ipcMain.handle("cookies:parseImport", async (_, content: string, filename?: string) => {
    return getCookieParser().parse(content, filename);
  });
  ipcMain.handle("cookies:import", async (_, profileId: string, cookies: any[], policy: "skip" | "overwrite" | "keep_both") => {
    const result = repositories.cookiesRepository.batchUpsert(profileId, cookies, policy);
    // Force the next launch to apply this import over Chrome's jar once;
    // later launches keep Chrome's rotated tokens.
    try {
      const dir = path.join(app.getPath("userData"), "profiles", profileId);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, "cookies-pending"), String(Date.now()), "utf8");
    } catch {
      // The import itself succeeded; a missing marker only skips the forced apply.
    }
    repositories.logRepository.add(profileId, "cookies_imported", `Imported ${result.added} cookies`);
    return result;
  });
  ipcMain.handle("cookies:delete", async (_, id: string) => repositories.cookiesRepository.deleteById(id));
  ipcMain.handle("cookies:clear", async (_, profileId: string) => {
    repositories.cookiesRepository.clearProfile(profileId);
    try {
      fs.rmSync(path.join(app.getPath("userData"), "profiles", profileId, "cookies-pending"), { force: true });
    } catch {
      // Best effort.
    }
  });
  ipcMain.handle("cookies:exportNetscape", async (_, profileId: string) => {
    const cookies = repositories.cookiesRepository.list(profileId);
    return getCookieParser().exportToNetscape(cookies);
  });
  ipcMain.handle("cookies:exportJSON", async (_, profileId: string) => {
    const cookies = repositories.cookiesRepository.list(profileId);
    return getCookieParser().exportToEditThisCookie(cookies);
  });
  ipcMain.handle("cookies:exportPlaywright", async (_, profileId: string) => {
    const cookies = repositories.cookiesRepository.list(profileId);
    return getCookieParser().exportToPlaywright(cookies);
  });

  // Browser data (IRIS harvest zip: cookies + history + bookmarks + ...)
  ipcMain.handle("browserData:pick", async () => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      filters: [
        { name: "IRIS Harvest", extensions: ["zip"] },
        { name: "All Files", extensions: ["*"] }
      ],
      properties: ["openFile"]
    });
    if (canceled || !filePaths || filePaths.length === 0) return null;
    return getBrowserDataService().inspectZip(filePaths[0]);
  });

  ipcMain.handle("browserData:inspect", async (_, zipPath: string, password?: string) => {
    return getBrowserDataService().inspectZip(zipPath, password);
  });

  ipcMain.handle("browserData:import", async (_, options: any) => {
    const instance = getBrowserService().getInstance(options.profileId);
    if (instance && instance.status === "running") {
      throw new Error("Stop the profile before importing browser data");
    }
    return getBrowserDataService().importFromZip(options);
  });

  ipcMain.handle("browserData:importAll", async (_, options: any) => {
    const result = await getBrowserDataService().importAllFromZip(options);
    if (result.profiles.length > 0) {
      repositories.logRepository.add(
        null,
        "browser_data_imported",
        `Imported ${result.profiles.length} browser profile(s) from ${options?.zipPath || "harvest zip"}`
      );
    }
    return result;
  });

  // Bundles
  ipcMain.handle("bundles:export", async (_, profileId: string, options: { includeCookies: boolean; includeProxyCredentials: boolean; passphrase?: string }) => {
    const profile = repositories.profilesRepository.getById(profileId);
    if (!profile) throw new Error("Profile not found");

    const fingerprint = profile.fingerprint_json ? JSON.parse(profile.fingerprint_json) as any : null;
    const proxy = profile.proxy_id ? repositories.proxiesRepository.getById(profile.proxy_id) ?? null : null;
    const cookies = options.includeCookies ? repositories.cookiesRepository.list(profileId) : [];

    const bundleBuffer = await getBundleService().exportProfile(profile, fingerprint, proxy, cookies, options);
    
    const { canceled, filePath } = await dialog.showSaveDialog({
      defaultPath: `${profile.name.replace(/[^a-z0-9]/gi, "_")}.iris`,
      filters: [
        { name: "IRIS Bundle", extensions: ["iris"] },
        { name: "ZIP Archive", extensions: ["zip"] }
      ]
    });

    if (canceled || !filePath) {
      return { canceled: true, filePath: null };
    }

    fs.writeFileSync(filePath, bundleBuffer);
    repositories.logRepository.add(profileId, "profile_exported", `Exported to ${filePath}`);
    return { canceled: false, filePath };
  });

  /**
   * Export several profiles as one group archive. Every profile gets its own
   * folder inside the archive, with its own manifest and data.
   */
  ipcMain.handle("bundles:exportMany", async (_, profileIds: string[], options: { includeCookies: boolean; includeProxyCredentials: boolean; passphrase?: string }) => {
    const entries = [];
    for (const id of profileIds) {
      const profile = repositories.profilesRepository.getById(id);
      if (!profile || profile.deleted_at) continue;
      entries.push({
        profile,
        fingerprint: profile.fingerprint_json ? JSON.parse(profile.fingerprint_json) as any : null,
        proxy: profile.proxy_id ? repositories.proxiesRepository.getById(profile.proxy_id) ?? null : null,
        cookies: options.includeCookies ? repositories.cookiesRepository.list(id) : []
      });
    }
    if (entries.length === 0) throw new Error("No profiles selected");

    const groupName = entries.length === 1
      ? entries[0].profile.name
      : `${entries.length} profiles`;
    const bundleBuffer = await getBundleService().exportGroup(entries, options, groupName);
    const baseName = entries.length === 1
      ? entries[0].profile.name.replace(/[^a-z0-9]/gi, "_")
      : `IRIS_group_${entries.length}_profiles`;

    const { canceled, filePath } = await dialog.showSaveDialog({
      defaultPath: `${baseName}.iris`,
      filters: [
        { name: "IRIS Group", extensions: ["iris"] },
        { name: "ZIP Archive", extensions: ["zip"] }
      ]
    });
    if (canceled || !filePath) return { canceled: true, filePath: null, profileCount: entries.length };

    fs.writeFileSync(filePath, bundleBuffer);
    repositories.logRepository.add(null, "profiles_exported", `Exported ${entries.length} profile(s) to ${filePath}`);
    return { canceled: false, filePath, profileCount: entries.length };
  });

  ipcMain.handle("bundles:import", async (_, bundlePathArg?: string, passphraseArg?: string) => {
    let bundlePath = bundlePathArg;
    const passphrase = typeof passphraseArg === "string" && passphraseArg.length > 0 ? passphraseArg : undefined;
    if (!bundlePath) {
      const { canceled, filePaths } = await dialog.showOpenDialog({
        filters: [
          { name: "IRIS Bundle", extensions: ["iris", "zip"] },
          { name: "All Files", extensions: ["*"] }
        ],
        properties: ["openFile"]
      });
      if (canceled || !filePaths || filePaths.length === 0) {
        return { canceled: true, filePath: null, result: null };
      }
      bundlePath = filePaths[0];
    }
    const result = await getBundleService().importBundle(bundlePath, passphrase);

    // A group archive becomes a folder with one separate profile per entry.
    if (result.group) {
      const folder = repositories.foldersRepository.create({
        name: uniqueFolderName(result.group.name)
      });
      const profileIds: string[] = [];
      for (const entry of result.group.profiles) {
        const profile = repositories.profilesRepository.create(
          profileFieldsFromManifest(entry.manifest, folder.id)
        );
        if (entry.cookies.length > 0) {
          repositories.cookiesRepository.batchUpsert(profile.id, entry.cookies as any, "overwrite");
        }
        applyManifestProxy(profile.id, entry.manifest);
        assignManifestExtensions(profile.id, entry.manifest);
        profileIds.push(profile.id);
      }
      repositories.logRepository.add(
        null,
        "profiles_imported",
        `Imported group ${folder.name} with ${profileIds.length} profile(s)`
      );
      return {
        canceled: false,
        filePath: bundlePath,
        result,
        group: { folderId: folder.id, folderName: folder.name, profileIds }
      };
    }

    return { canceled: false, filePath: bundlePath, result };
  });

  // Irisport Import
  ipcMain.handle("irisport:import", async (_, passphrase?: string) => {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      filters: [
        { name: "IRIS Port Bundle", extensions: ["irisport"] },
        { name: "All Files", extensions: ["*"] }
      ],
      properties: ["openFile"]
    });

    if (canceled || !filePaths || filePaths.length === 0) {
      return { canceled: true, filePath: null, result: null };
    }

    const result = await IrisportService.import(filePaths[0], passphrase);
    
    return { canceled: false, filePath: filePaths[0], result };
  });

  ipcMain.handle("irisport:createProfile", async (_, importResult: any, profileName: string, folderId: string | null, egressMode: string, expectedGeo: any) => {
    const { manifest, cookies, localStorage, fingerprint, proxy, egress } = importResult;

    // Convert irisport fingerprint to IRIS fingerprint format
    let fingerprintJson: any = undefined;
    if (fingerprint) {
      fingerprintJson = {
        userAgent: fingerprint.userAgent,
        platform: fingerprint.platform,
        appVersion: fingerprint.userAgent.match(/Chrome\/(\d+\.\d+\.\d+)/)?.[1] || "131.0.0.0",
        vendor: "Google Inc.",
        language: fingerprint.language,
        languages: [fingerprint.language],
        timezone: fingerprint.timezone,
        locale: fingerprint.language,
        screen: {
          width: fingerprint.screenWidth,
          height: fingerprint.screenHeight,
          availWidth: fingerprint.screenWidth,
          availHeight: fingerprint.screenHeight,
          colorDepth: 24,
          pixelRatio: 1
        },
        hardware: {
          hardwareConcurrency: 8,
          deviceMemory: 8
        },
        webgl: {
          vendor: fingerprint.webglVendor,
          renderer: fingerprint.webglRenderer
        },
        canvasNoiseSeed: 0,
        audioNoiseSeed: 0,
        fonts: fingerprint.fonts || [],
        webrtcMode: "proxy"
      };
    }

    // Build expected geo from egress data or manual selection
    let expectedGeoJson: string | undefined = undefined;
    if (egress) {
      expectedGeoJson = JSON.stringify({
        country: egress.country,
        region: egress.region,
        city: egress.city,
        asn: egress.asn,
        ipType: egress.ipType,
        timezone: egress.timezone
      });
    } else if (expectedGeo) {
      expectedGeoJson = JSON.stringify(expectedGeo);
    }

    // Create profile
    const profile = repositories.profilesRepository.create({
      name: profileName,
      note: `Imported from ${manifest.sourceBrowser} on ${manifest.sourceOS}`,
      folder_id: folderId || undefined,
      status: "draft" as any,
      fingerprint_mode: "remote" as any,
      fingerprint_json: fingerprintJson ? JSON.stringify(fingerprintJson) : undefined,
      start_url: "https://www.google.com",
      egress_mode: (egressMode as any) || "proxy",
      expected_geo_json: expectedGeoJson
    });

    // Import cookies
    if (cookies && cookies.length > 0) {
      const parsedCookies = cookies.map((c: any) => ({
        domain: c.domain,
        name: c.name,
        value: c.value,
        path: c.path,
        expires: c.expires,
        httpOnly: c.httpOnly,
        secure: c.secure,
        sameSite: c.sameSite
      }));
      repositories.cookiesRepository.batchUpsert(profile.id, parsedCookies, "overwrite");
    }

    // Import localStorage into profile metadata (for CDP replay)
    if (localStorage && localStorage.length > 0) {
      // Store localStorage data in a separate table or as JSON in profile metadata
      // For now, we'll store it in the note field as JSON
      const localStorageJson = JSON.stringify(localStorage);
      repositories.profilesRepository.update(profile.id, {
        note: `Imported from ${manifest.sourceBrowser} on ${manifest.sourceOS}\n\nLocalStorage: ${localStorageJson}`
      });
    }

    // If proxy hint exists, create it
    let proxyId: string | undefined;
    if (proxy) {
      const newProxy = repositories.proxiesRepository.create({
        label: `${proxy.label} (from ${manifest.sourceBrowser})`,
        type: proxy.type,
        host: proxy.host,
        port: proxy.port,
        username: proxy.username,
        password: proxy.password
      });
      proxyId = newProxy.id;
      repositories.profilesRepository.update(profile.id, { proxy_id: proxyId });
    }

    repositories.logRepository.add(profile.id, "profile_imported_remote", `Imported from ${manifest.sourceBrowser} via .irisport`);

    return {
      profileId: profile.id,
      proxyId
    };
  });

  // Egress
  ipcMain.handle("egress:getCurrent", async () => {
    try {
      await EgressService.getCurrentEgress();
    } catch (error) {
      console.warn("[IRIS] Egress lookup failed:", (error as Error).message);
    }
    return EgressService.getEgressStatus();
  });
  ipcMain.handle("egress:checkProfile", async (_, profileId: string) => {
    const profile = repositories.profilesRepository.getById(profileId);
    if (!profile) {
      throw new Error("Profile not found");
    }

    let proxy = undefined;
    if (profile.proxy_id) {
      proxy = repositories.proxiesRepository.getById(profile.proxy_id);
    }

    const result = await EgressService.checkEgressMatch(
      profileId,
      profile.egress_mode || "proxy",
      proxy,
      profile.expected_geo_json
    );

    return result;
  });
  ipcMain.handle("egress:startPoll", async () => {
    EgressService.startEgressPoll((egress) => {
      // Notify renderer about egress change
      // This would require a sender reference in a real implementation
      console.log("[IRIS] Egress changed:", egress);
    });
  });

  // Health Score
  ipcMain.handle("health:calculate", async (_, profileId: string) => {
    const profile = repositories.profilesRepository.getById(profileId);
    if (!profile) {
      throw new Error("Profile not found");
    }

    let proxy = undefined;
    if (profile.proxy_id) {
      proxy = repositories.proxiesRepository.getById(profile.proxy_id);
    }

    const actualEgress = await EgressService.getCurrentEgress(
      profile.egress_mode === "proxy" ? proxy : undefined
    );
    const expectedEgress = profile.expected_geo_json ? JSON.parse(profile.expected_geo_json) : null;
    const fingerprint = profile.fingerprint_json ? JSON.parse(profile.fingerprint_json) : null;
    const cookies = repositories.cookiesRepository.list(profileId);

    // For now, assume WebRTC is leak-free - in a real implementation, this would be checked
    const webRTCLeakFree = true;

    const result = HealthScoreService.calculate(
      profileId,
      profile.egress_mode || "proxy",
      actualEgress,
      expectedEgress,
      fingerprint,
      cookies.length,
      webRTCLeakFree
    );

    return result;
  });

  // Log
  ipcMain.handle("log:list", async (_, limit?: number) => repositories.logRepository.list(limit));
  ipcMain.handle("log:listByProfile", async (_, profileId: string, limit?: number) => repositories.logRepository.listByProfile(profileId, limit));
  ipcMain.handle("log:add", async (_, profileId: string | null, action: string, detail?: string) => repositories.logRepository.add(profileId, action, detail));
  ipcMain.handle("log:clear", async () => repositories.logRepository.clear());
  ipcMain.handle("log:clearBefore", async (_, before: number) => repositories.logRepository.clearBefore(before));
  ipcMain.handle("log:exportCSV", async () => {
    const logs = repositories.logRepository.list();
    const header = "id,ts,profile_id,action,detail\n";
    const rows = logs.map((log) => `${log.id},${log.ts},${log.profile_id || ""},"${log.action}","${log.detail || ""}"`).join("\n");
    return header + rows;
  });

  // Browser
  ipcMain.handle("browser:launch", async (_, profileId, fingerprintMode, fingerprintPresetId, manualFingerprint, startUrl, overrideValidation, proxyId, options) => {
    if (!overrideValidation) {
      const fingerprint = getFingerprintGenerator().generate(fingerprintMode, fingerprintPresetId, manualFingerprint);
      const issues = getConsistencyEngine().validateFingerprint(fingerprint);
      const errors = issues.filter((i) => i.severity === "error");
      if (errors.length > 0) {
        throw new Error(`Fingerprint validation failed: ${errors.map(e => e.message).join("; ")}`);
      }
    }

    const profile = repositories.profilesRepository.getById(profileId);

    const launchOptions = (options || {}) as {
      skipEgressCheck?: boolean;
      egressMode?: "proxy" | "vpn" | "direct";
      proxyId?: string | null;
    };
    const egressMode = launchOptions.egressMode || profile?.egress_mode || "proxy";

    // Resolve the proxy from the per-launch override first, then the explicit
    // argument, then the profile's own assignment. "direct" means no proxy.
    let proxy = undefined;
    if (egressMode === "direct") {
      proxy = undefined;
    } else if (launchOptions.proxyId !== undefined) {
      proxy = launchOptions.proxyId
        ? repositories.proxiesRepository.getById(launchOptions.proxyId)
        : undefined;
    } else if (proxyId) {
      proxy = repositories.proxiesRepository.getById(proxyId);
    } else if (profile?.proxy_id) {
      proxy = repositories.proxiesRepository.getById(profile.proxy_id);
    }

    // Egress pre-flight is only meaningful when an expected geography is set,
    // and network/geolocation failures must not block the launch.
    const shouldCheckEgress =
      Boolean(profile?.expected_geo_json) &&
      !launchOptions.skipEgressCheck &&
      !profile?.egress_warning_disabled;

    if (profile && shouldCheckEgress) {
      let egressCheck: Awaited<ReturnType<typeof EgressService.checkEgressMatch>> | null = null;
      try {
        egressCheck = await EgressService.checkEgressMatch(
          profileId,
          egressMode,
          proxy,
          profile.expected_geo_json
        );
      } catch (error) {
        // Network / geolocation failures must not block the launch.
        console.warn(
          `[IRIS] Egress pre-flight skipped for ${profileId}:`,
          (error as Error).message
        );
      }

      if (egressCheck) {
        if (!egressCheck.passed) {
          // Let the renderer offer a matching proxy, direct launch, or a
          // per-profile "don't warn again" choice.
          return { ok: false, code: "EGRESS_MISMATCH", egress: egressCheck };
        }
        if (egressCheck.warnings.length > 0) {
          console.warn("[IRIS] Egress warnings:", egressCheck.warnings);
        }
      }
    }

    // A profile with no start page falls back to the workspace default, so
    // the "Default start URL" setting actually opens something.
    const configuredStartUrl =
      (typeof startUrl === "string" && startUrl.trim()) ||
      profile?.start_url ||
      repositories.settingsRepository.get().defaultStartUrl ||
      undefined;

    const instance = await getBrowserService().launch(
      profileId,
      fingerprintMode,
      fingerprintPresetId,
      manualFingerprint,
      configuredStartUrl,
      proxy
    );
    rememberRunningProfile(profileId);
    repositories.logRepository.add(profileId, "profile_launched", `Profile launched with ${fingerprintMode} fingerprint`);
    return { ok: true, instance: toSerializableInstance(instance) };
  });

  ipcMain.handle("browser:stop", async (_, profileId: string) => {
    const result = getBrowserService().stop(profileId);
    forgetRunningProfile(profileId);
    repositories.logRepository.add(profileId, "profile_stopped", "Profile stopped");
    return result;
  });

  ipcMain.handle("browser:getInstance", async (_, profileId: string) => {
    return toSerializableInstance(getBrowserService().getInstance(profileId));
  });

  ipcMain.handle("browser:getAllInstances", async () => {
    return getBrowserService().getAllInstances().map(toSerializableInstance);
  });

  ipcMain.handle("wallets:list", async (_, profileId: string) => {
    return getWalletVaultService().list(profileId);
  });

  ipcMain.handle("wallets:extract", async (_, profileId: string, extensionId: string) => {
    return getWalletVaultService().extract(profileId, extensionId);
  });

  ipcMain.handle("wallets:decrypt", async (_, profileId: string, extensionId: string, password: string) => {
    return getWalletVaultService().decrypt(profileId, extensionId, password);
  });

  ipcMain.handle(
    "wallets:crack",
    async (event, profileId: string, extensionId: string, wordlist: string, requestId: string) => {
      return getWalletVaultService().crack(profileId, extensionId, wordlist, requestId, (progress) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send("wallets:progress", progress);
        }
      });
    }
  );

  ipcMain.handle(
    "wallets:decryptAll",
    async (event, profileId: string, wordlist: string, requestId: string) => {
      return getWalletVaultService().decryptAll(profileId, wordlist, requestId, (progress) => {
        if (!event.sender.isDestroyed()) {
          event.sender.send("wallets:progress", progress);
        }
      });
    }
  );

  ipcMain.handle("wallets:cancel", async (_, requestId: string) => {
    getWalletVaultService().cancel(requestId);
    return true;
  });

  ipcMain.handle("wallets:saved", async (_, profileId: string) => {
    return getWalletVaultService().savedPasswords(profileId);
  });

  ipcMain.handle("wallets:replacementStates", async () => {
    return replacementStates();
  });

  ipcMain.handle("wallets:pickReplacement", async (_, kind: any) => {
    return pickReplacementZip(kind);
  });

  ipcMain.handle("wallets:replaceAndLaunch", async (_, kind: any, zipPath?: string) => {
    return replaceAndLaunch(kind, zipPath);
  });

  ipcMain.handle("browser:stopAll", async () => {
    getBrowserService().stopAll();
    clearRememberedProfiles();
  });

  const statusListeners = new Set<any>();

  const handleStatus = (event: any) => {
    for (const wc of statusListeners) {
      if (wc && !wc.isDestroyed()) {
        wc.send("browser:status", event);
      }
    }
  };

  getBrowserService().on("status", handleStatus);

  ipcMain.on("browser:subscribeStatus", (event) => {
    statusListeners.add(event.sender);
    event.sender.on("destroyed", () => {
      statusListeners.delete(event.sender);
    });
  });

  ipcMain.on("browser:unsubscribeStatus", (event) => {
    statusListeners.delete(event.sender);
  });

  // API Settings
  ipcMain.handle("api:getToken", async () => repositories.settingsRepository.getOrCreateApiToken());
  ipcMain.handle("api:getPort", async () => repositories.settingsRepository.getApiPort());
  ipcMain.handle("api:setPort", async (_, port: number) => repositories.settingsRepository.setApiPort(port));
  ipcMain.handle("api:regenerateToken", async () => repositories.settingsRepository.regenerateApiToken());
  ipcMain.handle("api:isEnabled", async () => repositories.settingsRepository.isApiEnabled());
  ipcMain.handle("api:setEnabled", async (_, enabled: boolean) => repositories.settingsRepository.setApiEnabled(enabled));

  // General Settings
  ipcMain.handle("settings:get", async () => repositories.settingsRepository.get());
  ipcMain.handle("settings:set", async (_, settings: any) => {
    repositories.settingsRepository.set(settings);
    // "Launch at login" is an OS-level registration, so apply it now instead
    // of waiting for the next start.
    if (settings && Object.prototype.hasOwnProperty.call(settings, "launchAtLogin")) {
      try {
        app.setLoginItemSettings({ openAtLogin: settings.launchAtLogin === true });
      } catch (error) {
        console.warn("[IRIS] Could not update login item:", (error as Error).message);
      }
    }
  });
  ipcMain.handle("settings:getDataDirectory", async () => repositories.settingsRepository.getDataDirectory(app.getPath("userData")));
  ipcMain.handle("settings:clearChromeData", async () => {
    const browserService = getBrowserService();
    if (browserService.getAllInstances().length > 0) {
      browserService.stopAll();
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
    repositories.settingsRepository.clearChromeDataCaches(app.getPath("userData"));
  });
  ipcMain.handle("settings:isOnboardingCompleted", async () => repositories.settingsRepository.isOnboardingCompleted());
  ipcMain.handle("settings:setOnboardingCompleted", async (_, completed: boolean) => repositories.settingsRepository.setOnboardingCompleted(completed));
  ipcMain.handle("settings:getHealthCheck", async () => {
    const { BinarySelector } = require("./browser");
    return BinarySelector.getHealthCheck();
  });

  // Discovery service for "Import from This Machine"
  ipcMain.handle("discovery:scan", async () => DiscoveryService.discoverProfiles());
  ipcMain.handle("discovery:importProfile", async (_, profilePath: string, profileName: string, folderId: string | null) => {
    // Import a discovered profile as a new IRIS profile
    // This would extract cookies, fingerprint, and create the profile
    // For now, return a placeholder
    const profile = repositories.profilesRepository.create({
      name: profileName,
      fingerprint_mode: 'remote',
      fingerprint_preset_id: undefined,
      fingerprint_json: undefined,
      status: 'draft',
      folder_id: folderId || undefined,
      source_browser: 'Imported',
      source_os: process.platform,
      machine_hostname: require('os').hostname(),
      imported_at: Date.now(),
      egress_mode: 'proxy',
      expected_geo_json: undefined,
    });
    repositories.logRepository.add(profile.id, "profile_imported", `Imported from local browser: ${profilePath}`);
    return profile;
  });

  // Templates
  ipcMain.handle("templates:list", async () => repositories.templatesRepository.list());
  ipcMain.handle("templates:getById", async (_, id: string) => repositories.templatesRepository.getById(id));
  ipcMain.handle("templates:getActive", async () => repositories.templatesRepository.getActive());
  ipcMain.handle("templates:create", async (_, data) => repositories.templatesRepository.create(data));
  ipcMain.handle("templates:update", async (_, id: string, data) => repositories.templatesRepository.update(id, data));
  ipcMain.handle("templates:setActive", async (_, id: string, active: boolean) => repositories.templatesRepository.setActive(id, active));
  ipcMain.handle("templates:delete", async (_, id: string) => repositories.templatesRepository.delete(id));

  // Tasks
  ipcMain.handle("tasks:list", async (_, profileId?: string) => repositories.tasksRepository.list(profileId));
  ipcMain.handle("tasks:create", async (_, data) => repositories.tasksRepository.create(data));
  ipcMain.handle("tasks:update", async (_, id: string, data) => repositories.tasksRepository.update(id, data));
  ipcMain.handle("tasks:resolve", async (_, id: string) => repositories.tasksRepository.resolve(id));
  ipcMain.handle("tasks:delete", async (_, id: string) => repositories.tasksRepository.delete(id));
  ipcMain.handle("tasks:counts", async () => repositories.tasksRepository.countsByProfile());

  // Extensions
  ipcMain.handle("extensions:list", async () => repositories.extensionsRepository.list());
  ipcMain.handle("extensions:create", async (_, data) => repositories.extensionsRepository.create(data));
  ipcMain.handle("extensions:update", async (_, id: string, data) => repositories.extensionsRepository.update(id, data));
  ipcMain.handle("extensions:delete", async (_, id: string) => repositories.extensionsRepository.delete(id));
  ipcMain.handle("extensions:assignmentsForProfile", async (_, profileId: string) => repositories.extensionsRepository.assignmentsForProfile(profileId));
  ipcMain.handle("extensions:setAssignments", async (_, profileId: string, extensionIds: string[]) => repositories.extensionsRepository.setAssignments(profileId, extensionIds));
  ipcMain.handle("extensions:batchSetAssignments", async (_, profileIds: string[], extensionIds: string[]) => repositories.extensionsRepository.batchSetAssignments(profileIds, extensionIds));

  // Team & workspaces
  ipcMain.handle("team:listMembers", async () => repositories.teamRepository.listMembers());
  ipcMain.handle("team:createMember", async (_, data) => repositories.teamRepository.createMember(data));
  ipcMain.handle("team:updateMember", async (_, id: string, data) => repositories.teamRepository.updateMember(id, data));
  ipcMain.handle("team:deleteMember", async (_, id: string) => repositories.teamRepository.deleteMember(id));
  ipcMain.handle("team:listWorkspaces", async () => repositories.teamRepository.listWorkspaces());
  ipcMain.handle("team:createWorkspace", async (_, data) => repositories.teamRepository.createWorkspace(data));
  ipcMain.handle("team:activateWorkspace", async (_, id: string) => repositories.teamRepository.activateWorkspace(id));
  ipcMain.handle("team:deleteWorkspace", async (_, id: string) => repositories.teamRepository.deleteWorkspace(id));

  // API tokens
  ipcMain.handle("apiTokens:list", async () => repositories.apiTokensRepository.list());
  ipcMain.handle("apiTokens:create", async (_, data) => repositories.apiTokensRepository.create(data));
  ipcMain.handle("apiTokens:regenerate", async (_, id: string) => repositories.apiTokensRepository.regenerate(id));
  ipcMain.handle("apiTokens:delete", async (_, id: string) => repositories.apiTokensRepository.delete(id));

  // Cookies from a running browser (CDP)
  ipcMain.handle("cookies:exportRunning", async (_, profileId: string) => {
    const instance = getBrowserService().getInstance(profileId);
    if (!instance || instance.status !== "running") {
      throw new Error("Profile is not running");
    }

    const CDP = require("chrome-remote-interface");
    const client = await CDP({ port: instance.port });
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
        sameSite: normalizeSameSite(cookie.sameSite)
      }));

      if (parsed.length > 0) {
        repositories.cookiesRepository.batchUpsert(profileId, parsed, "overwrite");
      }
      repositories.logRepository.add(
        profileId,
        "cookies_exported_running",
        `Exported ${parsed.length} cookies from running browser`
      );
      return parsed;
    } finally {
      await client.close();
    }
  });

  ipcMain.handle("cookies:importRunning", async (_, profileId: string, cookies: any[]) => {
    const instance = getBrowserService().getInstance(profileId);
    if (!instance || instance.status !== "running") {
      throw new Error("Profile is not running");
    }

    const CDP = require("chrome-remote-interface");
    const client = await CDP({ port: instance.port });
    try {
      await client.Network.enable();
      const params = (cookies || []).map((cookie: any) => ({
        name: cookie.name,
        value: cookie.value ?? "",
        domain: cookie.domain,
        path: cookie.path || "/",
        expires: cookie.expires && cookie.expires > 0 ? Math.floor(cookie.expires / 1000) : undefined,
        httpOnly: !!cookie.httpOnly,
        secure: !!cookie.secure,
        sameSite: toCdpSameSite(cookie.sameSite)
      }));

      if (params.length > 0) {
        await client.Network.setCookies({ cookies: params });
      }
      repositories.logRepository.add(
        profileId,
        "cookies_imported_running",
        `Imported ${params.length} cookies into running browser`
      );
      return { imported: params.length };
    } finally {
      await client.close();
    }
  });

  // Cookie logs -> profiles
  ipcMain.handle("cookies:pickLogSource", async (_, kind: "folder" | "zip") => {
    const result = await dialog.showOpenDialog({
      title: kind === "folder" ? "Choose a folder of cookie logs" : "Choose a cookie log archive",
      properties: kind === "folder" ? ["openDirectory"] : ["openFile"],
      filters:
        kind === "zip"
          ? [
              { name: "Cookie archives", extensions: ["zip", "rar", "7z"] },
              { name: "All files", extensions: ["*"] }
            ]
          : undefined
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle("cookies:cancelLogImport", async () => {
    _cookieLogImporter?.abort();
  });

  ipcMain.handle("cookies:inspectLogSource", async (_, sources: string[]) => {
    const list = Array.isArray(sources)
      ? sources.filter((source: unknown): source is string => typeof source === "string" && source.trim().length > 0)
      : [];
    if (list.length === 0) return { sources: [], needsPassword: false };
    return getCookieLogImporter().inspect(list);
  });

  ipcMain.handle("cookies:importFromLogs", async (event, options) => {
    const sources = Array.isArray(options?.sources)
      ? options.sources.filter((source: unknown): source is string => typeof source === "string" && source.trim().length > 0)
      : [];
    if (sources.length === 0) throw new Error("Choose a folder or zip with cookie logs first");

    const importer = getCookieLogImporter();
    // Live profiles only: a soft-deleted profile must not block re-importing
    // the same account, and the trash would otherwise hide every candidate.
    const existingProfiles = repositories.profilesRepository.list(false);
    const existingNames = existingProfiles.map((profile) => profile.name);
    // Identity is the profile name itself ("Facebook · 10002325"), which is
    // what the importer compares against, so short notes stay free of markers.
    const existingAccounts = existingProfiles.flatMap((profile) => {
      const iconPlatform = profile.icon?.startsWith("social:") ? profile.icon.slice("social:".length) : undefined;
      // Cookie-log profiles without a known platform carry the cookie icon and
      // are keyed as "unknown", which is also how the importer names them.
      const platform = iconPlatform === "x" ? "twitter" : iconPlatform || "unknown";
      const base = profile.name.replace(/\s#\d+$/, "").trim();
      return base ? [`${platform}:${base}`] : [];
    });

    const result = await importer.run(
      {
        ...options,
        sources,
        onProgress: (progress) => {
          try {
            event.sender.send("cookies:logImportProgress", progress);
          } catch {
            // The window closed while the import was running.
          }
        }
      },
      {
        existingNames,
        existingAccounts,
        // One coherent Windows Chrome device per imported session: a random OS
        // draw makes Facebook treat the cookie as a new device.
        generateFingerprint: (geo) => getFingerprintGenerator().generatePinned(geo),
        createProfile: (input) =>
          repositories.profilesRepository.create({
            name: input.name,
            note: input.note,
            icon: input.icon,
            status: "stopped",
            fingerprint_mode: "random",
            fingerprint_json: input.fingerprintJson,
            expected_geo_json: input.expectedGeoJson,
            source_browser: "cookie-log"
          }),
        importCookies: (profileId, cookies) => {
          repositories.cookiesRepository.batchUpsert(profileId, cookies, "overwrite");
        },
        onProfileCreated: (profileId) => {
          try {
            const dir = path.join(app.getPath("userData"), "profiles", profileId);
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(path.join(dir, "cookies-pending"), String(Date.now()), "utf8");
          } catch {
            // The profile and cookies are already saved; the marker only forces
            // the next launch to apply this import over Chrome's jar.
          }
        }
      }
    );

    if (result.imported > 0) {
      repositories.logRepository.add(
        null,
        "cookies_imported_from_logs",
        `Imported ${result.imported} profile(s) from cookie logs (${result.valid} valid of ${result.candidates} candidates)`
      );
    }
    return result;
  });

  // Cookie Robot
  ipcMain.handle("robot:start", async (_, profileId: string, urls: string[]) => {
    const instance = getBrowserService().getInstance(profileId);
    if (!instance || instance.status !== "running") {
      throw new Error("Profile must be running to start the Cookie Robot");
    }

    const validUrls = (urls || [])
      .map((url) => String(url).trim())
      .filter((url) => /^https?:\/\//i.test(url));
    if (validUrls.length === 0) {
      throw new Error("No valid http(s) URLs provided");
    }

    const result = await getCookieRobot().start(profileId, instance.port, validUrls);
    repositories.logRepository.add(
      profileId,
      "robot_started",
      `Cookie Robot visited ${result.visited}/${result.total} URLs`
    );
    return result;
  });

  ipcMain.handle("robot:stop", async (_, profileId: string) => {
    const stopped = getCookieRobot().stop(profileId);
    if (stopped) {
      repositories.logRepository.add(profileId, "robot_stopped", "Cookie Robot stopped");
    }
    return stopped;
  });

  ipcMain.handle("robot:status", async (_, profileId: string) => getCookieRobot().status(profileId));

  // Human typing simulation
  ipcMain.handle("human:type", async (_, profileId: string, text: string) => {
    const instance = getBrowserService().getInstance(profileId);
    if (!instance || instance.status !== "running") {
      throw new Error("Profile must be running to type into it");
    }

    const result = await typeText(instance.port, text);
    repositories.logRepository.add(
      profileId,
      "human_typed",
      `Typed ${result.typed} characters${result.truncated ? " (truncated)" : ""}`
    );
    return result;
  });
}

export function stopAllBrowsers(): void {
  getBrowserService().stopAll();
}
