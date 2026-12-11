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
  ActionLog
} from "./database";
import type { RunningInstance, InstanceStatusEvent } from "./browser";
import type { Fingerprint, FingerprintPreset, FingerprintMode, ConsistencyIssue, VerifierReport } from "./fingerprint";
import type { Proxy, CreateProxy, UpdateProxy, ProxyCheckResult } from "./proxy";

// Re-export types for preload use
export type { UpdateProfile, UpdateFolder, UpdateTag, UpdateProxy, RunningInstance, InstanceStatusEvent, Fingerprint, FingerprintPreset, FingerprintMode, ConsistencyIssue, VerifierReport, Proxy, CreateProxy, ProxyCheckResult };

// Profiles
export interface ProfilesIPC {
  list: (archived?: boolean) => Promise<Profile[]>;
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
}

// Fingerprint
export interface FingerprintIPC {
  getPresets: () => Promise<FingerprintPreset[]>;
  generate: (mode: FingerprintMode, presetId?: string, manualFingerprint?: Fingerprint) => Promise<Fingerprint>;
  validate: (fingerprint: Fingerprint) => Promise<ConsistencyIssue[]>;
  verify: (fingerprintMode: FingerprintMode, fingerprintPresetId?: string, manualFingerprint?: Fingerprint, headless?: boolean) => Promise<VerifierReport>;
}

// Folders
export interface FoldersIPC {
  list: () => Promise<Folder[]>;
  getById: (id: string) => Promise<Folder | undefined>;
  create: (data: CreateFolder) => Promise<Folder>;
  update: (id: string, data: UpdateFolder) => Promise<Folder | undefined>;
  delete: (id: string) => Promise<void>;
}

// Tags
export interface TagsIPC {
  list: () => Promise<Tag[]>;
  getById: (id: string) => Promise<Tag | undefined>;
  create: (data: CreateTag) => Promise<Tag>;
  update: (id: string, data: UpdateTag) => Promise<Tag | undefined>;
  delete: (id: string) => Promise<void>;
}

// Proxies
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

// Log
export interface LogIPC {
  list: (limit?: number) => Promise<ActionLog[]>;
  listByProfile: (profileId: string, limit?: number) => Promise<ActionLog[]>;
  add: (profileId: string | null, action: string, detail?: string) => Promise<ActionLog>;
  clear: () => Promise<void>;
  clearBefore: (before: number) => Promise<void>;
}

// Browser
export interface BrowserIPC {
  launch: (profileId: string, fingerprintMode?: FingerprintMode, fingerprintPresetId?: string, manualFingerprint?: Fingerprint, startUrl?: string, overrideValidation?: boolean, proxyId?: string) => Promise<RunningInstance>;
  stop: (profileId: string) => Promise<boolean>;
  getInstance: (profileId: string) => Promise<RunningInstance | undefined>;
  getAllInstances: () => Promise<RunningInstance[]>;
  stopAll: () => Promise<void>;
  onStatus: (callback: (event: InstanceStatusEvent) => void) => () => void;
}

// Combined IPC API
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
  log: LogIPC;
  browser: BrowserIPC;
}
