import { getDatabase } from "../index";
import crypto from "crypto";
import { app } from "electron";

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
}

export const settingsRepository = {
  get: (): Settings => {
    const db = getDatabase();
    const row = db.prepare("SELECT * FROM settings WHERE id = 1").get() as any;
    if (!row) {
      return {};
    }
    return {
      apiToken: row.api_token,
      apiPort: row.api_port,
      apiEnabled: row.api_enabled === 1,
      startMinimized: row.start_minimized === 1,
      launchAtLogin: row.launch_at_login === 1,
      preferredBinary: row.preferred_binary,
      customChromiumPath: row.custom_chromium_path,
      defaultStartUrl: row.default_start_url,
      language: row.language,
      onboardingCompleted: row.onboarding_completed === 1,
      usePatchedEngine: row.use_patched_engine === 1
    };
  },

  set: (settings: Partial<Settings>): void => {
    const db = getDatabase();
    const existing = db.prepare("SELECT * FROM settings WHERE id = 1").get();
    
    if (existing) {
      const stmt = db.prepare(`
        UPDATE settings SET 
          api_token = ?, api_port = ?, api_enabled = ?, 
          start_minimized = ?, launch_at_login = ?,
          preferred_binary = ?, custom_chromium_path = ?, default_start_url = ?,
          language = ?, onboarding_completed = ?, use_patched_engine = ?
        WHERE id = 1
      `);
      stmt.run(
        settings.apiToken || null,
        settings.apiPort || null,
        settings.apiEnabled === true ? 1 : 0,
        settings.startMinimized === true ? 1 : 0,
        settings.launchAtLogin === true ? 1 : 0,
        settings.preferredBinary || null,
        settings.customChromiumPath || null,
        settings.defaultStartUrl || null,
        settings.language || null,
        settings.onboardingCompleted === true ? 1 : 0,
        settings.usePatchedEngine === true ? 1 : 0
      );
    } else {
      const stmt = db.prepare(`
        INSERT INTO settings (id, api_token, api_port, api_enabled, start_minimized, launch_at_login, preferred_binary, custom_chromium_path, default_start_url, language, onboarding_completed, use_patched_engine)
        VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      stmt.run(
        settings.apiToken || null,
        settings.apiPort || null,
        settings.apiEnabled === true ? 1 : 0,
        settings.startMinimized === true ? 1 : 0,
        settings.launchAtLogin === true ? 1 : 0,
        settings.preferredBinary || null,
        settings.customChromiumPath || null,
        settings.defaultStartUrl || null,
        settings.language || null,
        settings.onboardingCompleted === true ? 1 : 0,
        settings.usePatchedEngine === true ? 1 : 0
      );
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

  getDataDirectory: (): string => {
    return app.getPath("userData");
  },

  clearChromeDataCaches: (): void => {
    const userDataPath = app.getPath("userData");
    const fs = require("fs");
    const path = require("path");
    
    const chromeDataPath = path.join(userDataPath, "chrome-data");
    if (fs.existsSync(chromeDataPath)) {
      fs.rmSync(chromeDataPath, { recursive: true, force: true });
    }
  }
};
