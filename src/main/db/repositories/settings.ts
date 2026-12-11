import { getDatabase } from "../index";
import crypto from "crypto";

export interface Settings {
  apiToken?: string;
  apiPort?: number;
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
      apiPort: row.api_port
    };
  },

  set: (settings: Partial<Settings>): void => {
    const db = getDatabase();
    const existing = db.prepare("SELECT * FROM settings WHERE id = 1").get();
    
    if (existing) {
      const stmt = db.prepare(`
        UPDATE settings SET api_token = ?, api_port = ? WHERE id = 1
      `);
      stmt.run(settings.apiToken || null, settings.apiPort || null);
    } else {
      const stmt = db.prepare(`
        INSERT INTO settings (id, api_token, api_port) VALUES (1, ?, ?)
      `);
      stmt.run(settings.apiToken || null, settings.apiPort || null);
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
  }
};
