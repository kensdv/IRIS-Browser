import { getDatabase } from "../index";
import crypto from "crypto";

export interface Settings {
  apiToken?: string;
  apiPort?: number;
  apiEnabled?: boolean;
  startMinimized?: boolean;
  launchAtLogin?: boolean;
  preferredBinary?: "system" | "bundled";
  customChromiumPath?: string;
  defaultStartUrl?: string;
  language?: string;
  onboardingCompleted?: boolean;
  usePatchedEngine?: boolean;
  /* Octo-parity preferences */
  theme?: "light" | "dark" | "system";
  accent?: string;
  compactDensity?: boolean;
  autoSignOut30Days?: boolean;
  workspaceEmail?: string;
  workspaceLabel?: string;
  /** Last time the app was opened, used by autoSignOut30Days. */
  lastActiveAt?: number;
}

// The canonical settings table (migration 001) is a key/value store:
//   settings(key TEXT PRIMARY KEY, value TEXT NOT NULL)
// Older installs may still have the legacy single-row table created by
// migration 005: settings(id, api_token, api_port, ...). Both are supported.
type SettingsColumn =
  | "api_token"
  | "api_port"
  | "api_enabled"
  | "start_minimized"
  | "launch_at_login"
  | "preferred_binary"
  | "custom_chromium_path"
  | "default_start_url"
  | "language"
  | "onboarding_completed"
  | "use_patched_engine"
  | "theme"
  | "accent"
  | "compact_density"
  | "auto_sign_out_30_days"
  | "workspace_email"
  | "workspace_label"
  | "last_active_at";

const FIELD_TO_COLUMN: Record<keyof Settings, SettingsColumn> = {
  apiToken: "api_token",
  apiPort: "api_port",
  apiEnabled: "api_enabled",
  startMinimized: "start_minimized",
  launchAtLogin: "launch_at_login",
  preferredBinary: "preferred_binary",
  customChromiumPath: "custom_chromium_path",
  defaultStartUrl: "default_start_url",
  language: "language",
  onboardingCompleted: "onboarding_completed",
  usePatchedEngine: "use_patched_engine",
  theme: "theme",
  accent: "accent",
  compactDensity: "compact_density",
  autoSignOut30Days: "auto_sign_out_30_days",
  workspaceEmail: "workspace_email",
  workspaceLabel: "workspace_label",
  lastActiveAt: "last_active_at"
};

const BOOLEAN_FIELDS: (keyof Settings)[] = [
  "apiEnabled",
  "startMinimized",
  "launchAtLogin",
  "onboardingCompleted",
  "usePatchedEngine",
  "compactDensity",
  "autoSignOut30Days"
];

const NUMBER_FIELDS: (keyof Settings)[] = ["apiPort", "lastActiveAt"];

interface TableInfo {
  name: string;
}

function getTableColumns(db: ReturnType<typeof getDatabase>): string[] | null {
  try {
    const table = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'settings'")
      .get() as { name?: string } | undefined;
    if (!table) return null;
    const cols = db.prepare("PRAGMA table_info(settings)").all() as TableInfo[];
    return cols.map((c) => c.name);
  } catch {
    return null;
  }
}

function encodeValue(value: unknown): string {
  // Store scalars as JSON so booleans/numbers round-trip, strings stay readable.
  return JSON.stringify(value);
}

function decodeValue(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return raw;
  }
}

function coerce(field: keyof Settings, value: unknown): any {
  if (value === undefined || value === null) return undefined;
  if (BOOLEAN_FIELDS.includes(field)) {
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return value === 1;
    if (typeof value === "string") return value === "1" || value.toLowerCase() === "true";
    return Boolean(value);
  }
  if (NUMBER_FIELDS.includes(field)) {
    const n = typeof value === "number" ? value : Number(value);
    return Number.isFinite(n) ? n : undefined;
  }
  if (field === "preferredBinary") {
    return value === "system" || value === "bundled" ? value : undefined;
  }
  return typeof value === "string" ? value : String(value);
}

function readKeyValue(db: ReturnType<typeof getDatabase>): Settings {
  const rows = db.prepare("SELECT key, value FROM settings").all() as { key: string; value: string }[];
  const settings: Settings = {};
  for (const row of rows) {
    const field = row.key as keyof Settings;
    if (!(field in FIELD_TO_COLUMN)) continue;
    const decoded = coerce(field, decodeValue(row.value));
    if (decoded !== undefined) {
      (settings as any)[field] = decoded;
    }
  }
  return settings;
}

function readLegacyRow(db: ReturnType<typeof getDatabase>): Settings {
  const row = db.prepare("SELECT * FROM settings WHERE id = 1").get() as Record<string, any> | undefined;
  if (!row) return {};
  const settings: Settings = {};
  for (const [field, column] of Object.entries(FIELD_TO_COLUMN) as [keyof Settings, SettingsColumn][]) {
    const decoded = coerce(field, row[column]);
    if (decoded !== undefined) {
      (settings as any)[field] = decoded;
    }
  }
  return settings;
}

function writeKeyValue(db: ReturnType<typeof getDatabase>, settings: Partial<Settings>): void {
  const stmt = db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
  );
  for (const [field, value] of Object.entries(settings) as [keyof Settings, unknown][]) {
    if (value === undefined) continue;
    if (!(field in FIELD_TO_COLUMN)) continue;
    stmt.run(field, encodeValue(value));
  }
}

function writeLegacyRow(db: ReturnType<typeof getDatabase>, settings: Partial<Settings>): void {
  const existing = db.prepare("SELECT id FROM settings WHERE id = 1").get() as { id?: number } | undefined;
  const available = new Set(getTableColumns(db) || []);
  const columns: string[] = [];
  const values: unknown[] = [];

  for (const [field, value] of Object.entries(settings) as [keyof Settings, unknown][]) {
    if (value === undefined) continue;
    if (!(field in FIELD_TO_COLUMN)) continue;
    const column = FIELD_TO_COLUMN[field];
    if (!available.has(column)) continue;
    columns.push(column);
    if (BOOLEAN_FIELDS.includes(field)) {
      values.push(value ? 1 : 0);
    } else {
      values.push(value);
    }
  }

  if (columns.length === 0) return;

  if (existing) {
    const assignments = columns.map((c) => `${c} = ?`).join(", ");
    db.prepare(`UPDATE settings SET ${assignments} WHERE id = 1`).run(...values);
  } else {
    const placeholders = columns.map(() => "?").join(", ");
    db.prepare(`INSERT INTO settings (id, ${columns.join(", ")}) VALUES (1, ${placeholders})`).run(...values);
  }
}

export const settingsRepository = {
  get: (): Settings => {
    const db = getDatabase();
    const columns = getTableColumns(db);
    if (!columns) {
      return {};
    }
    if (columns.includes("key")) {
      return readKeyValue(db);
    }
    if (columns.includes("id")) {
      return readLegacyRow(db);
    }
    return {};
  },

  set: (settings: Partial<Settings>): void => {
    const db = getDatabase();
    const columns = getTableColumns(db);
    if (!columns) return;
    if (columns.includes("key")) {
      writeKeyValue(db, settings);
      return;
    }
    if (columns.includes("id")) {
      writeLegacyRow(db, settings);
    }
  },

  getOrCreateApiToken: (): string => {
    const settings = settingsRepository.get();
    if (settings.apiToken) {
      return settings.apiToken;
    }

    const token = crypto.randomBytes(32).toString("hex");
    settingsRepository.set({ apiToken: token });
    return token;
  },

  getApiPort: (): number => {
    const settings = settingsRepository.get();
    return settings.apiPort || 50325;
  },

  setApiPort: (port: number): void => {
    settingsRepository.set({ apiPort: port });
  },

  regenerateApiToken: (): string => {
    const token = crypto.randomBytes(32).toString("hex");
    settingsRepository.set({ apiToken: token });
    return token;
  },

  isApiEnabled: (): boolean => {
    const settings = settingsRepository.get();
    return settings.apiEnabled !== false;
  },

  setApiEnabled: (enabled: boolean): void => {
    settingsRepository.set({ apiEnabled: enabled });
  },

  isOnboardingCompleted: (): boolean => {
    const settings = settingsRepository.get();
    return settings.onboardingCompleted === true;
  },

  setOnboardingCompleted: (completed: boolean): void => {
    settingsRepository.set({ onboardingCompleted: completed });
  },

  getDataDirectory: (userDataPath: string): string => {
    return userDataPath;
  },

  clearChromeDataCaches: (userDataPath: string): void => {
    const fs = require("fs");
    const path = require("path");
    const profilesRoot = path.join(userDataPath, "profiles");
    try {
      if (fs.existsSync(profilesRoot)) {
        for (const entry of fs.readdirSync(profilesRoot, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          fs.rmSync(path.join(profilesRoot, entry.name), { recursive: true, force: true });
        }
      }
    } catch {
      // Best effort.
    }
    const legacy = path.join(userDataPath, "chrome-data");
    if (fs.existsSync(legacy)) {
      fs.rmSync(legacy, { recursive: true, force: true });
    }
  }
};
