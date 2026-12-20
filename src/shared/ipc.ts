import type { AuthResult, AuthSession, AuthStatus, DeviceSession, HeartbeatResult, LicenseSignInPayload, SignInPayload, SignUpPayload, TotpSetup } from "./auth";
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
  Cookie,
  Template,
  CreateTemplate,
  ProfileTask,
  CreateTask,
  Extension,
  CreateExtension,
  ApiToken,
  CreateApiToken,
  TeamMember,
  Workspace
} from "./database";
import type { RunningInstance, InstanceStatusEvent } from "./browser";
import type { Fingerprint, FingerprintPreset, FingerprintMode, FingerprintGeo, ConsistencyIssue, VerifierReport } from "./fingerprint";
import type { Proxy, CreateProxy, UpdateProxy, ProxyCheckResult } from "./proxy";
import type {
  ParsedCookie,
  ImportResult,
  CookieLogImportOptions,
  CookieLogImportResult,
  CookieLogInspectResult,
  CookieLogProgress
} from "./cookies";
import type { BundleManifest, BundleExportOptions, BundleImportResult } from "./bundles";
import type { IrisportImportResult } from "./irisport";
import type { EgressCheckResult, EgressLaunchOptions } from "./egress";
import type {
  BrowserDataBulkImportOptions,
  BrowserDataBulkImportResult,
  BrowserDataCatalog,
  BrowserDataImportOptions,
  BrowserDataImportResult,
  StagedBrowserData
} from "./browserData";
import type {
  LedgerReplacementKind,
  LedgerReplacementState,
  LedgerReplaceResult,
  WalletCrackProgress,
  WalletCrackResult,
  WalletDecryptResult,
  WalletHubDecryptResult,
  WalletVaultDetails,
  WalletVaultEntry
} from "./walletVault";

export type { Profile, CreateProfile, Folder, CreateFolder, Tag, CreateTag, ActionLog, UpdateProfile, UpdateFolder, UpdateTag, UpdateProxy, RunningInstance, InstanceStatusEvent, Fingerprint, FingerprintPreset, FingerprintMode, FingerprintGeo, ConsistencyIssue, VerifierReport, Proxy, CreateProxy, ProxyCheckResult, ParsedCookie, ImportResult, Cookie, CookieLogImportOptions, CookieLogImportResult, CookieLogInspectResult, CookieLogProgress, BundleManifest, BundleExportOptions, BundleImportResult, IrisportImportResult, Template, CreateTemplate, ProfileTask, CreateTask, Extension, CreateExtension, ApiToken, CreateApiToken, TeamMember, Workspace, BrowserDataCatalog, BrowserDataImportOptions, BrowserDataImportResult, BrowserDataBulkImportOptions, BrowserDataBulkImportResult, StagedBrowserData, WalletVaultEntry, WalletVaultDetails, WalletCrackProgress, WalletCrackResult, WalletDecryptResult, WalletHubDecryptResult, LedgerReplacementKind, LedgerReplacementState, LedgerReplaceResult };
export type { EgressGeo, EgressCheckResult, EgressLaunchOptions } from "./egress";

export type BrowserLaunchResult =
  | { ok: true; instance: RunningInstance }
  | { ok: false; code: "EGRESS_MISMATCH"; egress: EgressCheckResult };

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
  batchCreate: (data: CreateProfile[], tagIds?: string[][]) => Promise<Profile[]>;
  clone: (id: string, count?: number) => Promise<Profile[]>;
  getTaskCounts: () => Promise<Record<string, { upcoming: number; triggered: number; resolved: number }>>;
}

export interface FingerprintIPC {
  getPresets: () => Promise<FingerprintPreset[]>;
  generate: (mode: FingerprintMode, presetId?: string, manualFingerprint?: Fingerprint, geo?: FingerprintGeo) => Promise<Fingerprint>;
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
  exportRunning: (profileId: string) => Promise<ParsedCookie[]>;
  importRunning: (profileId: string, cookies: ParsedCookie[]) => Promise<{ imported: number }>;
  pickLogSource: (kind: "folder" | "zip") => Promise<string | null>;
  /** Check whether a folder/zip is readable and which archives need a password. */
  inspectLogSource: (sources: string[]) => Promise<CookieLogInspectResult>;
  importFromLogs: (options: CookieLogImportOptions) => Promise<CookieLogImportResult>;
  cancelLogImport: () => Promise<void>;
  onLogImportProgress: (callback: (event: CookieLogProgress) => void) => () => void;
}

export interface CookieRobotStatus {
  running: boolean;
  profileId: string;
  total: number;
  visited: number;
  currentUrl: string | null;
  visitedUrls: string[];
  urls: string[];
  startedAt?: number;
}

export interface CookieRobotStartResult {
  started: boolean;
  total: number;
  visited: number;
}

export interface RobotIPC {
  start: (profileId: string, urls: string[]) => Promise<CookieRobotStartResult>;
  stop: (profileId: string) => Promise<boolean>;
  status: (profileId: string) => Promise<CookieRobotStatus>;
}

export interface HumanTypeResult {
  typed: number;
  total: number;
  truncated: boolean;
}

export interface HumanIPC {
  type: (profileId: string, text: string) => Promise<HumanTypeResult>;
}

export interface BrowserDataIPC {
  /** Open a file picker and inspect the chosen harvest zip. */
  pick: () => Promise<BrowserDataCatalog | null>;
  /** Inspect a zip by absolute path; a password unlocks an encrypted archive. */
  inspect: (zipPath: string, password?: string) => Promise<BrowserDataCatalog>;
  /** Copy a profile from the zip into an IRIS profile. */
  import: (options: BrowserDataImportOptions) => Promise<BrowserDataImportResult>;
  /** Create one IRIS profile per browser/profile in the zip. */
  importAll: (options: BrowserDataBulkImportOptions) => Promise<BrowserDataBulkImportResult>;
}

export interface BundlesIPC {
  export: (profileId: string, options: BundleExportOptions) => Promise<{ canceled: boolean; filePath: string | null }>;
  exportMany: (
    profileIds: string[],
    options: BundleExportOptions
  ) => Promise<{ canceled: boolean; filePath: string | null; profileCount: number }>;
  import: (bundlePath?: string, passphrase?: string) => Promise<{
    canceled: boolean;
    filePath: string | null;
    result: BundleImportResult | null;
    group?: { folderId: string; folderName: string; profileIds: string[] };
  }>;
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

export type SyncActionType = "navigate" | "reload" | "click" | "type" | "scroll";

export interface SyncActionPayload {
  type: SyncActionType;
  url?: string;
  selector?: string;
  text?: string;
  amount?: number;
}

export interface SyncActionResult {
  ok: number;
  total: number;
  errors: { profileId: string; error: string }[];
}

export interface AuthIPC {
  status: () => Promise<AuthStatus>;
  signUp: (payload: SignUpPayload) => Promise<AuthResult>;
  signIn: (payload: SignInPayload) => Promise<AuthResult>;
  signInLicense: (payload: LicenseSignInPayload) => Promise<AuthResult>;
  getSession: () => Promise<AuthSession | null>;
  signOut: () => Promise<void>;
  heartbeat: () => Promise<HeartbeatResult>;
  listDevices: () => Promise<DeviceSession[]>;
  revokeDevice: (id: string) => Promise<{ revokedCurrent: boolean }>;
  totpSetup: () => Promise<TotpSetup>;
  totpEnable: (code: string) => Promise<{ ok: boolean; error?: string }>;
  totpDisable: (code: string) => Promise<{ ok: boolean; error?: string }>;
}

export interface BrowserIPC {
  syncAction: (profileIds: string[], action: SyncActionPayload) => Promise<SyncActionResult>;
  launch: (
    profileId: string,
    fingerprintMode?: FingerprintMode,
    fingerprintPresetId?: string,
    manualFingerprint?: Fingerprint,
    startUrl?: string,
    overrideValidation?: boolean,
    proxyId?: string,
    options?: EgressLaunchOptions
  ) => Promise<BrowserLaunchResult>;
  stop: (profileId: string) => Promise<boolean>;
  getInstance: (profileId: string) => Promise<RunningInstance | undefined>;
  getAllInstances: () => Promise<RunningInstance[]>;
  stopAll: () => Promise<void>;
  onStatus: (callback: (event: InstanceStatusEvent) => void) => () => void;
}

export interface WalletVaultIPC {
  list: (profileId: string) => Promise<WalletVaultEntry[]>;
  extract: (profileId: string, extensionId: string) => Promise<WalletVaultDetails>;
  decrypt: (profileId: string, extensionId: string, password: string) => Promise<WalletDecryptResult>;
  crack: (
    profileId: string,
    extensionId: string,
    wordlist: string,
    requestId: string
  ) => Promise<WalletCrackResult>;
  decryptAll: (
    profileId: string,
    wordlist: string,
    requestId: string
  ) => Promise<WalletHubDecryptResult>;
  cancel: (requestId: string) => Promise<boolean>;
  saved: (profileId: string) => Promise<Record<string, any>>;
  replacementStates: () => Promise<LedgerReplacementState[]>;
  pickReplacement: (kind: LedgerReplacementKind) => Promise<LedgerReplacementState>;
  replaceAndLaunch: (
    kind: LedgerReplacementKind,
    zipPath?: string
  ) => Promise<LedgerReplaceResult>;
  onProgress: (callback: (progress: WalletCrackProgress) => void) => () => void;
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

export interface TemplatesIPC {
  list: () => Promise<Template[]>;
  getById: (id: string) => Promise<Template | undefined>;
  getActive: () => Promise<Template | undefined>;
  create: (data: CreateTemplate) => Promise<Template>;
  update: (id: string, data: Partial<CreateTemplate>) => Promise<Template | undefined>;
  setActive: (id: string, active: boolean) => Promise<void>;
  delete: (id: string) => Promise<void>;
}

export interface TasksIPC {
  list: (profileId?: string) => Promise<ProfileTask[]>;
  create: (data: CreateTask) => Promise<ProfileTask>;
  update: (id: string, data: Partial<CreateTask> & { status?: ProfileTask["status"] }) => Promise<ProfileTask | undefined>;
  resolve: (id: string) => Promise<void>;
  delete: (id: string) => Promise<void>;
  counts: () => Promise<Record<string, { upcoming: number; triggered: number; resolved: number }>>;
}

export interface ExtensionsIPC {
  list: () => Promise<Extension[]>;
  create: (data: CreateExtension) => Promise<Extension>;
  update: (id: string, data: Partial<CreateExtension>) => Promise<Extension | undefined>;
  delete: (id: string) => Promise<void>;
  assignmentsForProfile: (profileId: string) => Promise<{ extension_id: string; enabled: number }[]>;
  setAssignments: (profileId: string, extensionIds: string[]) => Promise<void>;
  batchSetAssignments: (profileIds: string[], extensionIds: string[]) => Promise<void>;
}

export interface TeamIPC {
  listMembers: () => Promise<TeamMember[]>;
  createMember: (data: { email: string; role?: "master" | "member"; status?: TeamMember["status"]; folder_ids_json?: string; permissions_json?: string }) => Promise<TeamMember>;
  updateMember: (id: string, data: Partial<TeamMember>) => Promise<TeamMember | undefined>;
  deleteMember: (id: string) => Promise<void>;
  listWorkspaces: () => Promise<Workspace[]>;
  createWorkspace: (data: { email: string; label: string; active?: boolean }) => Promise<Workspace>;
  activateWorkspace: (id: string) => Promise<void>;
  deleteWorkspace: (id: string) => Promise<void>;
}

export interface ApiTokensIPC {
  list: () => Promise<ApiToken[]>;
  create: (data: CreateApiToken) => Promise<ApiToken>;
  regenerate: (id: string) => Promise<ApiToken | undefined>;
  delete: (id: string) => Promise<void>;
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
  browserData: BrowserDataIPC;
  wallets: WalletVaultIPC;
  bundles: BundlesIPC;
  irisport: IrisportIPC;
  egress: EgressIPC;
  health: HealthIPC;
  log: LogIPC;
  browser: BrowserIPC;
  auth: AuthIPC;
  api: ApiIPC;
  settings: SettingsIPC;
  discovery: DiscoveryIPC;
  templates: TemplatesIPC;
  tasks: TasksIPC;
  extensions: ExtensionsIPC;
  team: TeamIPC;
  apiTokens: ApiTokensIPC;
  robot: RobotIPC;
  human: HumanIPC;
}
