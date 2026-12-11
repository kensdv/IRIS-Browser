import type {
  Profile,
  CreateProfile,
  UpdateProfile,
  Folder,
  CreateFolder,
  UpdateFolder,
  Tag,
  CreateTag,
  UpdateTag,
  ActionLog,
  Cookie
} from "./database";
import type { RunningInstance, InstanceStatusEvent } from "./browser";
import type { Fingerprint, FingerprintPreset, FingerprintMode, ConsistencyIssue, VerifierReport } from "./fingerprint";
import type { Proxy, CreateProxy, UpdateProxy, ProxyCheckResult } from "./proxy";
import type { ParsedCookie, ImportResult } from "./cookies";
import type { BundleManifest, BundleExportOptions, BundleImportResult } from "./bundles";
import type { IrisportImportResult } from "./irisport";

export type { UpdateProfile, UpdateFolder, UpdateTag, UpdateProxy, RunningInstance, InstanceStatusEvent, Fingerprint, FingerprintPreset, FingerprintMode, ConsistencyIssue, VerifierReport, Proxy, CreateProxy, ProxyCheckResult, ParsedCookie, ImportResult, Cookie, BundleManifest, BundleExportOptions, BundleImportResult, IrisportImportResult };

export interface DiscoveredProfile {
  browser: string;
  browserPath: string;
  profilePath: string;
  displayName: string;
  cookieCount: number;
  lastModified: number;
  isLocked: boolean;
  estimatedLogins: number;
}

export interface ProfilesIPC {
  list: (archived?: boolean) => Promise<Profile[]>;
  search: (query: string, archived?: boolean) => Promise<Profile[]>;
  sortBy: (sortBy: "name" | "created" | "last_launched" | "status", order: "asc" | "desc", archived?: boolean) => Promise<Profile[]>;
  filterByFolder: (folderId: string | null, archived?: boolean) => Promise<Profile[]>;
  filterByTags: (tagIds: string[], archived?: boolean) => Promise<Profile[]>;
  getById: (id: string) => Promise<Profile | undefined>;
  create: (data: CreateProfile) => Promise<Profile>;
  update: (id: string, data: UpdateProfile) => Promise<Profile | undefined>;
  softDelete: (id: string) => Promise<void>;
  restore: (id: string) => Promise<void>;
  purge: (id: string) => Promise<void>;
  updateLastLaunched: (id: string) => Promise<void>;
  updateStatus: (id: string, status: Profile["status"]) => Promise<void>;
  addTag: (profileId: string, tagId: string) => Promise<void>;
  removeTag: (profileId: string, tagId: string) => Promise<void>;
  getTags: (profileId: string) => Promise<Tag[]>;
  moveToFolder: (profileId: string, folderId: string | null) => Promise<void>;
  batchMoveToFolder: (profileIds: string[], folderId: string | null) => Promise<void>;
  batchAddTag: (profileIds: string[], tagId: string) => Promise<void>;
  batchRemoveTag: (profileIds: string[], tagId: string) => Promise<void>;
  batchSoftDelete: (profileIds: string[]) => Promise<void>;
  batchPurge: (profileIds: string[]) => Promise<void>;
}

export interface FingerprintIPC {
  getPresets: () => Promise<FingerprintPreset[]>;
  generate: (mode: FingerprintMode, presetId?: string, manualFingerprint?: Fingerprint) => Promise<Fingerprint>;
  validate: (fingerprint: Fingerprint) => Promise<ConsistencyIssue[]>;
  verify: (fingerprintMode: FingerprintMode, fingerprintPresetId?: string, manualFingerprint?: Fingerprint, headless?: boolean) => Promise<VerifierReport>;
}

export interface FoldersIPC {
  list: () => Promise<Folder[]>;
  getById: (id: string) => Promise<Folder | undefined>;
  create: (data: CreateFolder) => Promise<Folder>;
  update: (id: string, data: UpdateFolder) => Promise<Folder | undefined>;
  delete: (id: string) => Promise<void>;
  reorder: (folderIds: string[]) => Promise<void>;
}

export interface TagsIPC {
  list: () => Promise<Tag[]>;
  getById: (id: string) => Promise<Tag | undefined>;
  create: (data: CreateTag) => Promise<Tag>;
  update: (id: string, data: UpdateTag) => Promise<Tag | undefined>;
  delete: (id: string) => Promise<void>;
  getUsage: (id: string) => Promise<number>;
}

export interface ProxiesIPC {
  list: () => Promise<Proxy[]>;
  getById: (id: string) => Promise<Proxy | undefined>;
  create: (data: CreateProxy) => Promise<Proxy>;
  update: (id: string, data: UpdateProxy) => Promise<Proxy | undefined>;
  delete: (id: string) => Promise<void>;
  check: (id: string) => Promise<ProxyCheckResult>;
  checkAll: () => Promise<ProxyCheckResult[]>;
  importFromText: (text: string, format: "url" | "csv") => Promise<Proxy[]>;
}

export interface CookiesIPC {
  list: (profileId: string) => Promise<Cookie[]>;
  search: (profileId: string, query: string) => Promise<Cookie[]>;
  parseImport: (content: string, filename?: string) => Promise<ImportResult>;
  import: (profileId: string, cookies: ParsedCookie[], policy: "skip" | "overwrite" | "keep_both") => Promise<{ added: number; skipped: number; updated: number }>;
  delete: (id: string) => Promise<void>;
  clear: (profileId: string) => Promise<void>;
  exportNetscape: (profileId: string) => Promise<string>;
  exportJSON: (profileId: string) => Promise<string>;
  exportPlaywright: (profileId: string) => Promise<string>;
}

export interface BundlesIPC {
  export: (profileId: string, options: BundleExportOptions) => Promise<{ canceled: boolean; filePath: string | null }>;
  import: () => Promise<{ canceled: boolean; filePath: string | null; result: BundleImportResult | null }>;
}

export interface IrisportIPC {
  import: (passphrase?: string) => Promise<{ canceled: boolean; filePath: string | null; result: IrisportImportResult | null }>;
  createProfile: (importResult: IrisportImportResult, profileName: string, folderId: string | null, egressMode: string, expectedGeo: any) => Promise<{ profileId: string; proxyId?: string }>;
}

export interface EgressIPC {
  getCurrent: () => Promise<{ egress: any; lastCheck: number }>;
  checkProfile: (profileId: string) => Promise<any>;
  startPoll: () => Promise<void>;
}

export interface HealthIPC {
  calculate: (profileId: string) => Promise<any>;
}

export interface LogIPC {
  list: (limit?: number) => Promise<ActionLog[]>;
  listByProfile: (profileId: string, limit?: number) => Promise<ActionLog[]>;
  add: (profileId: string | null, action: string, detail?: string) => Promise<ActionLog>;
  clear: () => Promise<void>;
  clearBefore: (before: number) => Promise<void>;
  exportCSV: () => Promise<string>;
}

export interface BrowserIPC {
  launch: (profileId: string, fingerprintMode?: FingerprintMode, fingerprintPresetId?: string, manualFingerprint?: Fingerprint, startUrl?: string, overrideValidation?: boolean, proxyId?: string) => Promise<RunningInstance>;
  stop: (profileId: string) => Promise<boolean>;
  getInstance: (profileId: string) => Promise<RunningInstance | undefined>;
  getAllInstances: () => Promise<RunningInstance[]>;
  stopAll: () => Promise<void>;
  onStatus: (callback: (event: InstanceStatusEvent) => void) => () => void;
}

export interface ApiIPC {
  getToken: () => Promise<string>;
  getPort: () => Promise<number>;
  setPort: (port: number) => Promise<void>;
  regenerateToken: () => Promise<string>;
  isEnabled: () => Promise<boolean>;
  setEnabled: (enabled: boolean) => Promise<void>;
}

export interface SettingsIPC {
  get: () => Promise<any>;
  set: (settings: any) => Promise<void>;
  getDataDirectory: () => Promise<string>;
  clearChromeData: () => Promise<void>;
  isOnboardingCompleted: () => Promise<boolean>;
  setOnboardingCompleted: (completed: boolean) => Promise<void>;
  getHealthCheck: () => Promise<{ passed: boolean; message: string; capabilities: any }>;
}

export interface DiscoveryIPC {
  scan: () => Promise<DiscoveredProfile[]>;
  importProfile: (profilePath: string, profileName: string, folderId: string | null) => Promise<Profile>;
}

export interface IpcApi {
  getVersion: () => Promise<string>;
  window: {
    minimize: () => void;
    maximize: () => void;
    close: () => void;
    isMaximized: () => Promise<boolean>;
  };
  profiles: ProfilesIPC;
  fingerprint: FingerprintIPC;
  folders: FoldersIPC;
  tags: TagsIPC;
  proxies: ProxiesIPC;
  cookies: CookiesIPC;
  bundles: BundlesIPC;
  irisport: IrisportIPC;
  egress: EgressIPC;
  health: HealthIPC;
  log: LogIPC;
  browser: BrowserIPC;
  api: ApiIPC;
  settings: SettingsIPC;
  discovery: DiscoveryIPC;
}
