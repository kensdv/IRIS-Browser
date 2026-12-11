import { ipcMain, BrowserWindow, dialog, app } from "electron";
import fs from "fs";
import * as repositories from "./db/repositories";
import { BrowserService } from "./browser";
import { FingerprintGenerator, ConsistencyEngine, FingerprintVerifier } from "./fingerprint";
import { ProxyService } from "./proxy";
import { CookieParser } from "./cookies";
import { BundleService } from "./bundles";
import { IrisportService } from "./irisport";
import { EgressService } from "./egress";
import { HealthScoreService } from "./health";
import { DiscoveryService } from "./discovery";
import type { IpcApi } from "../shared/ipc";

let _browserService: BrowserService | null = null;
let _fingerprintGenerator: FingerprintGenerator | null = null;
let _consistencyEngine: ConsistencyEngine | null = null;
let _fingerprintVerifier: FingerprintVerifier | null = null;
let _proxyService: ProxyService | null = null;
let _cookieParser: CookieParser | null = null;
let _bundleService: BundleService | null = null;

function getBrowserService(): BrowserService {
  if (!_browserService) _browserService = new BrowserService();
  return _browserService;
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

function getBundleService(): BundleService {
  if (!_bundleService) _bundleService = new BundleService();
  return _bundleService;
}

export function runStartupTasks(): void {
  const purged = repositories.profilesRepository.autoPurgeOld(30);
  if (purged > 0) {
    console.log(`[IRIS] Auto-purged ${purged} profiles older than 30 days from trash`);
  }
}

export function registerIpcHandlers(): void {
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
  ipcMain.handle("profiles:update", async (_, id: string, data) => repositories.profilesRepository.update(id, data));
  ipcMain.handle("profiles:softDelete", async (_, id: string) => {
    repositories.profilesRepository.softDelete(id);
    repositories.logRepository.add(id, "profile_deleted", "Profile moved to trash");
  });
  ipcMain.handle("profiles:restore", async (_, id: string) => {
    repositories.profilesRepository.restore(id);
    repositories.logRepository.add(id, "profile_restored", "Profile restored from trash");
  });
  ipcMain.handle("profiles:purge", async (_, id: string) => {
    repositories.profilesRepository.purge(id);
    repositories.logRepository.add(id, "profile_purged", "Profile permanently deleted");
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
    repositories.profilesRepository.batchPurge(profileIds);
    repositories.logRepository.add(null, "profiles_purged", `Permanently deleted ${profileIds.length} profiles`);
  });

  // Fingerprint
  ipcMain.handle("fingerprint:getPresets", async () => getFingerprintGenerator().getPresets());
  ipcMain.handle("fingerprint:generate", async (_, mode, presetId, manualFingerprint) => {
    return getFingerprintGenerator().generate(mode, presetId, manualFingerprint);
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
    return result;
  });
  ipcMain.handle("proxies:checkAll", async () => {
    const proxies = repositories.proxiesRepository.list();
    const results = await Promise.all(
      proxies.map(async (proxy) => {
        const result = await getProxyService().checkProxy(proxy);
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
        ? getProxyService().parseProxyLine(line)
        : getProxyService().parseCSVLine(line);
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
    repositories.logRepository.add(profileId, "cookies_imported", `Imported ${result.added} cookies`);
    return result;
  });
  ipcMain.handle("cookies:delete", async (_, id: string) => repositories.cookiesRepository.deleteById(id));
  ipcMain.handle("cookies:clear", async (_, profileId: string) => repositories.cookiesRepository.clearProfile(profileId));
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

  // Bundles
  ipcMain.handle("bundles:export", async (_, profileId: string, options: { includeCookies: boolean; includeProxyCredentials: boolean; passphrase?: string }) => {
    const profile = repositories.profilesRepository.getById(profileId);
    if (!profile) throw new Error("Profile not found");

    const fingerprint = profile.fingerprint_json ? JSON.parse(profile.fingerprint_json) as any : null;
    const proxy = profile.proxy_id ? repositories.proxiesRepository.getById(profileId) ?? null : null;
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

  ipcMain.handle("bundles:import", async () => {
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

    const bundlePath = filePaths[0];
    const result = await getBundleService().importBundle(bundlePath);
    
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
    }

    repositories.logRepository.add(profile.id, "profile_imported_remote", `Imported from ${manifest.sourceBrowser} via .irisport`);

    return {
      profileId: profile.id,
      proxyId
    };
  });

  // Egress
  ipcMain.handle("egress:getCurrent", async () => EgressService.getEgressStatus());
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
  ipcMain.handle("browser:launch", async (_, profileId, fingerprintMode, fingerprintPresetId, manualFingerprint, startUrl, overrideValidation, proxyId) => {
    if (!overrideValidation) {
      const fingerprint = getFingerprintGenerator().generate(fingerprintMode, fingerprintPresetId, manualFingerprint);
      const issues = getConsistencyEngine().validateFingerprint(fingerprint);
      const errors = issues.filter((i) => i.severity === "error");
      if (errors.length > 0) {
        throw new Error(`Fingerprint validation failed: ${errors.map(e => e.message).join("; ")}`);
      }
    }

    // Egress pre-flight check
    const profile = repositories.profilesRepository.getById(profileId);
    if (profile) {
      let proxy = undefined;
      if (profile.proxy_id) {
        proxy = repositories.proxiesRepository.getById(profile.proxy_id);
      }

      const egressCheck = await EgressService.checkEgressMatch(
        profileId,
        profile.egress_mode || "proxy",
        proxy,
        profile.expected_geo_json
      );

      if (!egressCheck.passed) {
        throw new Error(`Egress check failed: ${egressCheck.mismatches.join("; ")}`);
      }

      if (egressCheck.warnings.length > 0) {
        console.warn("[IRIS] Egress warnings:", egressCheck.warnings);
      }
    }

    let proxy = undefined;
    if (proxyId) {
      proxy = repositories.proxiesRepository.getById(proxyId);
    }

    const instance = getBrowserService().launch(profileId, fingerprintMode, fingerprintPresetId, manualFingerprint, startUrl, proxy);
    repositories.logRepository.add(profileId, "profile_launched", `Profile launched with ${fingerprintMode} fingerprint`);
    return instance;
  });

  ipcMain.handle("browser:stop", async (_, profileId: string) => {
    const result = getBrowserService().stop(profileId);
    repositories.logRepository.add(profileId, "profile_stopped", "Profile stopped");
    return result;
  });

  ipcMain.handle("browser:getInstance", async (_, profileId: string) => {
    return getBrowserService().getInstance(profileId);
  });

  ipcMain.handle("browser:getAllInstances", async () => {
    return getBrowserService().getAllInstances();
  });

  ipcMain.handle("browser:stopAll", async () => {
    getBrowserService().stopAll();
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
  ipcMain.handle("settings:set", async (_, settings: any) => repositories.settingsRepository.set(settings));
  ipcMain.handle("settings:getDataDirectory", async () => repositories.settingsRepository.getDataDirectory(app.getPath("userData")));
  ipcMain.handle("settings:clearChromeData", async () => repositories.settingsRepository.clearChromeDataCaches(app.getPath("userData")));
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
}

export function stopAllBrowsers(): void {
  const { BrowserService } = require("./browser");
  const service = new BrowserService();
  service.stopAll();
}
