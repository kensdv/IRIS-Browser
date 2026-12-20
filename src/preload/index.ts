import { contextBridge, ipcRenderer } from "electron";
import type { IpcApi, InstanceStatusEvent } from "@shared/ipc";

const api: IpcApi = {
  getVersion: () => ipcRenderer.invoke("get-version"),
  window: {
    minimize: () => ipcRenderer.send("window-minimize"),
    maximize: () => ipcRenderer.send("window-maximize"),
    close: () => ipcRenderer.send("window-close"),
    isMaximized: () => ipcRenderer.invoke("window-is-maximized")
  },
  profiles: {
    list: (archived?: boolean) => ipcRenderer.invoke("profiles:list", archived),
    search: (query, archived) => ipcRenderer.invoke("profiles:search", query, archived),
    sortBy: (sortBy, order, archived) => ipcRenderer.invoke("profiles:sortBy", sortBy, order, archived),
    filterByFolder: (folderId, archived) => ipcRenderer.invoke("profiles:filterByFolder", folderId, archived),
    filterByTags: (tagIds, archived) => ipcRenderer.invoke("profiles:filterByTags", tagIds, archived),
    getById: (id: string) => ipcRenderer.invoke("profiles:getById", id),
    create: (data) => ipcRenderer.invoke("profiles:create", data),
    update: (id: string, data) => ipcRenderer.invoke("profiles:update", id, data),
    softDelete: (id: string) => ipcRenderer.invoke("profiles:softDelete", id),
    restore: (id: string) => ipcRenderer.invoke("profiles:restore", id),
    purge: (id: string) => ipcRenderer.invoke("profiles:purge", id),
    updateLastLaunched: (id: string) => ipcRenderer.invoke("profiles:updateLastLaunched", id),
    updateStatus: (id: string, status) => ipcRenderer.invoke("profiles:updateStatus", id, status),
    addTag: (profileId: string, tagId: string) => ipcRenderer.invoke("profiles:addTag", profileId, tagId),
    removeTag: (profileId: string, tagId: string) => ipcRenderer.invoke("profiles:removeTag", profileId, tagId),
    getTags: (profileId: string) => ipcRenderer.invoke("profiles:getTags", profileId),
    moveToFolder: (profileId, folderId) => ipcRenderer.invoke("profiles:moveToFolder", profileId, folderId),
    batchMoveToFolder: (profileIds, folderId) => ipcRenderer.invoke("profiles:batchMoveToFolder", profileIds, folderId),
    batchAddTag: (profileIds, tagId) => ipcRenderer.invoke("profiles:batchAddTag", profileIds, tagId),
    batchRemoveTag: (profileIds, tagId) => ipcRenderer.invoke("profiles:batchRemoveTag", profileIds, tagId),
    batchSoftDelete: (profileIds) => ipcRenderer.invoke("profiles:batchSoftDelete", profileIds),
    batchPurge: (profileIds) => ipcRenderer.invoke("profiles:batchPurge", profileIds),
    batchCreate: (data, tagIds) => ipcRenderer.invoke("profiles:batchCreate", data, tagIds),
    clone: (id: string, count?: number) => ipcRenderer.invoke("profiles:clone", id, count),
    getTaskCounts: () => ipcRenderer.invoke("profiles:getTaskCounts")
  },
  fingerprint: {
    getPresets: () => ipcRenderer.invoke("fingerprint:getPresets"),
    generate: (mode, presetId, manualFingerprint, geo) => ipcRenderer.invoke("fingerprint:generate", mode, presetId, manualFingerprint, geo),
    validate: (fingerprint) => ipcRenderer.invoke("fingerprint:validate", fingerprint),
    verify: (fingerprintMode, fingerprintPresetId, manualFingerprint, headless) => ipcRenderer.invoke("fingerprint:verify", fingerprintMode, fingerprintPresetId, manualFingerprint, headless)
  },
  folders: {
    list: () => ipcRenderer.invoke("folders:list"),
    getById: (id: string) => ipcRenderer.invoke("folders:getById", id),
    create: (data) => ipcRenderer.invoke("folders:create", data),
    update: (id: string, data) => ipcRenderer.invoke("folders:update", id, data),
    delete: (id: string) => ipcRenderer.invoke("folders:delete", id),
    reorder: (folderIds) => ipcRenderer.invoke("folders:reorder", folderIds)
  },
  tags: {
    list: () => ipcRenderer.invoke("tags:list"),
    getById: (id: string) => ipcRenderer.invoke("tags:getById", id),
    create: (data) => ipcRenderer.invoke("tags:create", data),
    update: (id: string, data) => ipcRenderer.invoke("tags:update", id, data),
    delete: (id: string) => ipcRenderer.invoke("tags:delete", id),
    getUsage: (id: string) => ipcRenderer.invoke("tags:getUsage", id)
  },
  proxies: {
    list: () => ipcRenderer.invoke("proxies:list"),
    getById: (id: string) => ipcRenderer.invoke("proxies:getById", id),
    create: (data) => ipcRenderer.invoke("proxies:create", data),
    update: (id: string, data) => ipcRenderer.invoke("proxies:update", id, data),
    delete: (id: string) => ipcRenderer.invoke("proxies:delete", id),
    check: (id: string) => ipcRenderer.invoke("proxies:check", id),
    checkAll: () => ipcRenderer.invoke("proxies:checkAll"),
    importFromText: (text, format) => ipcRenderer.invoke("proxies:importFromText", text, format)
  },
  cookies: {
    list: (profileId: string) => ipcRenderer.invoke("cookies:list", profileId),
    search: (profileId: string, query: string) => ipcRenderer.invoke("cookies:search", profileId, query),
    parseImport: (content, filename) => ipcRenderer.invoke("cookies:parseImport", content, filename),
    import: (profileId, cookies, policy) => ipcRenderer.invoke("cookies:import", profileId, cookies, policy),
    delete: (id: string) => ipcRenderer.invoke("cookies:delete", id),
    clear: (profileId: string) => ipcRenderer.invoke("cookies:clear", profileId),
    exportNetscape: (profileId: string) => ipcRenderer.invoke("cookies:exportNetscape", profileId),
    exportJSON: (profileId: string) => ipcRenderer.invoke("cookies:exportJSON", profileId),
    exportPlaywright: (profileId: string) => ipcRenderer.invoke("cookies:exportPlaywright", profileId),
    exportRunning: (profileId: string) => ipcRenderer.invoke("cookies:exportRunning", profileId),
    importRunning: (profileId, cookies) => ipcRenderer.invoke("cookies:importRunning", profileId, cookies),
    pickLogSource: (kind) => ipcRenderer.invoke("cookies:pickLogSource", kind),
    inspectLogSource: (sources: string[]) => ipcRenderer.invoke("cookies:inspectLogSource", sources),
    importFromLogs: (options) => ipcRenderer.invoke("cookies:importFromLogs", options),
    cancelLogImport: () => ipcRenderer.invoke("cookies:cancelLogImport"),
    onLogImportProgress: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, event: Parameters<typeof callback>[0]) => callback(event);
      ipcRenderer.on("cookies:logImportProgress", listener);
      return () => ipcRenderer.removeListener("cookies:logImportProgress", listener);
    }
  },
  browserData: {
    pick: () => ipcRenderer.invoke("browserData:pick"),
    inspect: (zipPath: string, password?: string) => ipcRenderer.invoke("browserData:inspect", zipPath, password),
    import: (options) => ipcRenderer.invoke("browserData:import", options),
    importAll: (options) => ipcRenderer.invoke("browserData:importAll", options)
  },
  wallets: {
    list: (profileId) => ipcRenderer.invoke("wallets:list", profileId),
    extract: (profileId, extensionId) => ipcRenderer.invoke("wallets:extract", profileId, extensionId),
    decrypt: (profileId, extensionId, password) =>
      ipcRenderer.invoke("wallets:decrypt", profileId, extensionId, password),
    crack: (profileId, extensionId, wordlist, requestId) =>
      ipcRenderer.invoke("wallets:crack", profileId, extensionId, wordlist, requestId),
    decryptAll: (profileId, wordlist, requestId) =>
      ipcRenderer.invoke("wallets:decryptAll", profileId, wordlist, requestId),
    cancel: (requestId) => ipcRenderer.invoke("wallets:cancel", requestId),
    saved: (profileId) => ipcRenderer.invoke("wallets:saved", profileId),
    replacementStates: () => ipcRenderer.invoke("wallets:replacementStates"),
    pickReplacement: (kind) => ipcRenderer.invoke("wallets:pickReplacement", kind),
    replaceAndLaunch: (kind, zipPath) =>
      ipcRenderer.invoke("wallets:replaceAndLaunch", kind, zipPath),
    onProgress: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, progress: Parameters<typeof callback>[0]) =>
        callback(progress);
      ipcRenderer.on("wallets:progress", listener);
      return () => ipcRenderer.removeListener("wallets:progress", listener);
    }
  },
  bundles: {
    export: (profileId, options) => ipcRenderer.invoke("bundles:export", profileId, options),
    exportMany: (profileIds, options) => ipcRenderer.invoke("bundles:exportMany", profileIds, options),
    import: (bundlePath?: string, passphrase?: string) =>
      ipcRenderer.invoke("bundles:import", bundlePath, passphrase)
  },
  irisport: {
    import: (passphrase?: string) => ipcRenderer.invoke("irisport:import", passphrase),
    createProfile: (importResult: any, profileName: string, folderId: string | null, egressMode: string, expectedGeo: any) => ipcRenderer.invoke("irisport:createProfile", importResult, profileName, folderId, egressMode, expectedGeo)
  },
  egress: {
    getCurrent: () => ipcRenderer.invoke("egress:getCurrent"),
    checkProfile: (profileId: string) => ipcRenderer.invoke("egress:checkProfile", profileId),
    startPoll: () => ipcRenderer.invoke("egress:startPoll")
  },
  health: {
    calculate: (profileId: string) => ipcRenderer.invoke("health:calculate", profileId)
  },
  log: {
    list: (limit?: number) => ipcRenderer.invoke("log:list", limit),
    listByProfile: (profileId: string, limit?: number) => ipcRenderer.invoke("log:listByProfile", profileId, limit),
    add: (profileId: string | null, action: string, detail?: string) => ipcRenderer.invoke("log:add", profileId, action, detail),
    clear: () => ipcRenderer.invoke("log:clear"),
    clearBefore: (before: number) => ipcRenderer.invoke("log:clearBefore", before),
    exportCSV: () => ipcRenderer.invoke("log:exportCSV")
  },
  auth: {
    status: () => ipcRenderer.invoke("auth:status"),
    signUp: (payload) => ipcRenderer.invoke("auth:signUp", payload),
    signIn: (payload) => ipcRenderer.invoke("auth:signIn", payload),
    signInLicense: (payload) => ipcRenderer.invoke("auth:signInLicense", payload),
    getSession: () => ipcRenderer.invoke("auth:getSession"),
    signOut: () => ipcRenderer.invoke("auth:signOut"),
    heartbeat: () => ipcRenderer.invoke("auth:heartbeat"),
    listDevices: () => ipcRenderer.invoke("auth:listDevices"),
    revokeDevice: (id: string) => ipcRenderer.invoke("auth:revokeDevice", id),
    totpSetup: () => ipcRenderer.invoke("auth:totpSetup"),
    totpEnable: (code: string) => ipcRenderer.invoke("auth:totpEnable", code),
    totpDisable: (code: string) => ipcRenderer.invoke("auth:totpDisable", code)
  },
  browser: {
    syncAction: (profileIds, action) => ipcRenderer.invoke("browser:syncAction", profileIds, action),
    launch: (profileId, fingerprintMode, fingerprintPresetId, manualFingerprint, startUrl, overrideValidation, proxyId, options) => ipcRenderer.invoke("browser:launch", profileId, fingerprintMode, fingerprintPresetId, manualFingerprint, startUrl, overrideValidation, proxyId, options),
    stop: (profileId: string) => ipcRenderer.invoke("browser:stop", profileId),
    getInstance: (profileId: string) => ipcRenderer.invoke("browser:getInstance", profileId),
    getAllInstances: () => ipcRenderer.invoke("browser:getAllInstances"),
    stopAll: () => ipcRenderer.invoke("browser:stopAll"),
    onStatus: (callback: (event: InstanceStatusEvent) => void) => {
      const listener = (_event: any, data: InstanceStatusEvent) => callback(data);
      ipcRenderer.send("browser:subscribeStatus");
      ipcRenderer.on("browser:status", listener);
      return () => {
        ipcRenderer.removeListener("browser:status", listener);
        ipcRenderer.send("browser:unsubscribeStatus");
      };
    }
  },
  api: {
    getToken: () => ipcRenderer.invoke("api:getToken"),
    getPort: () => ipcRenderer.invoke("api:getPort"),
    setPort: (port: number) => ipcRenderer.invoke("api:setPort", port),
    regenerateToken: () => ipcRenderer.invoke("api:regenerateToken"),
    isEnabled: () => ipcRenderer.invoke("api:isEnabled"),
    setEnabled: (enabled: boolean) => ipcRenderer.invoke("api:setEnabled", enabled)
  },
  settings: {
    get: () => ipcRenderer.invoke("settings:get"),
    set: (settings: any) => ipcRenderer.invoke("settings:set", settings),
    getDataDirectory: () => ipcRenderer.invoke("settings:getDataDirectory"),
    clearChromeData: () => ipcRenderer.invoke("settings:clearChromeData"),
    isOnboardingCompleted: () => ipcRenderer.invoke("settings:isOnboardingCompleted"),
    setOnboardingCompleted: (completed: boolean) => ipcRenderer.invoke("settings:setOnboardingCompleted", completed),
    getHealthCheck: () => ipcRenderer.invoke("settings:getHealthCheck")
  },
  discovery: {
    scan: () => ipcRenderer.invoke("discovery:scan"),
    importProfile: (profilePath: string, profileName: string, folderId: string | null) => ipcRenderer.invoke("discovery:importProfile", profilePath, profileName, folderId)
  },
  templates: {
    list: () => ipcRenderer.invoke("templates:list"),
    getById: (id: string) => ipcRenderer.invoke("templates:getById", id),
    getActive: () => ipcRenderer.invoke("templates:getActive"),
    create: (data) => ipcRenderer.invoke("templates:create", data),
    update: (id: string, data) => ipcRenderer.invoke("templates:update", id, data),
    setActive: (id: string, active: boolean) => ipcRenderer.invoke("templates:setActive", id, active),
    delete: (id: string) => ipcRenderer.invoke("templates:delete", id)
  },
  tasks: {
    list: (profileId?: string) => ipcRenderer.invoke("tasks:list", profileId),
    create: (data) => ipcRenderer.invoke("tasks:create", data),
    update: (id: string, data) => ipcRenderer.invoke("tasks:update", id, data),
    resolve: (id: string) => ipcRenderer.invoke("tasks:resolve", id),
    delete: (id: string) => ipcRenderer.invoke("tasks:delete", id),
    counts: () => ipcRenderer.invoke("tasks:counts")
  },
  extensions: {
    list: () => ipcRenderer.invoke("extensions:list"),
    create: (data) => ipcRenderer.invoke("extensions:create", data),
    update: (id: string, data) => ipcRenderer.invoke("extensions:update", id, data),
    delete: (id: string) => ipcRenderer.invoke("extensions:delete", id),
    assignmentsForProfile: (profileId: string) => ipcRenderer.invoke("extensions:assignmentsForProfile", profileId),
    setAssignments: (profileId: string, extensionIds: string[]) => ipcRenderer.invoke("extensions:setAssignments", profileId, extensionIds),
    batchSetAssignments: (profileIds: string[], extensionIds: string[]) => ipcRenderer.invoke("extensions:batchSetAssignments", profileIds, extensionIds)
  },
  team: {
    listMembers: () => ipcRenderer.invoke("team:listMembers"),
    createMember: (data) => ipcRenderer.invoke("team:createMember", data),
    updateMember: (id: string, data) => ipcRenderer.invoke("team:updateMember", id, data),
    deleteMember: (id: string) => ipcRenderer.invoke("team:deleteMember", id),
    listWorkspaces: () => ipcRenderer.invoke("team:listWorkspaces"),
    createWorkspace: (data) => ipcRenderer.invoke("team:createWorkspace", data),
    activateWorkspace: (id: string) => ipcRenderer.invoke("team:activateWorkspace", id),
    deleteWorkspace: (id: string) => ipcRenderer.invoke("team:deleteWorkspace", id)
  },
  apiTokens: {
    list: () => ipcRenderer.invoke("apiTokens:list"),
    create: (data) => ipcRenderer.invoke("apiTokens:create", data),
    regenerate: (id: string) => ipcRenderer.invoke("apiTokens:regenerate", id),
    delete: (id: string) => ipcRenderer.invoke("apiTokens:delete", id)
  },
  robot: {
    start: (profileId: string, urls: string[]) => ipcRenderer.invoke("robot:start", profileId, urls),
    stop: (profileId: string) => ipcRenderer.invoke("robot:stop", profileId),
    status: (profileId: string) => ipcRenderer.invoke("robot:status", profileId)
  },
  human: {
    type: (profileId: string, text: string) => ipcRenderer.invoke("human:type", profileId, text)
  }
};

contextBridge.exposeInMainWorld("iris", api);

declare global {
  interface Window {
    iris: IpcApi;
  }
}
