import { randomBytes } from "crypto";
import { getDatabase } from "../index";
import type { ApiToken, CreateApiToken } from "../../../shared/database";

function generateToken(): string {
  return `iris_${randomBytes(24).toString("hex")}`;
}

export const apiTokensRepository = {
  list: (): ApiToken[] =>
    getDatabase().prepare("SELECT * FROM api_tokens ORDER BY created_at DESC").all() as ApiToken[],

  create: (data: CreateApiToken): ApiToken => {
    const db = getDatabase();
    const id = crypto.randomUUID();
    const token = generateToken();
    db.prepare(`
      INSERT INTO api_tokens (id, name, token, permissions_json, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(id, data.name, token, data.permissions_json ?? null, Date.now());
    return db.prepare("SELECT * FROM api_tokens WHERE id = ?").get(id) as ApiToken;
  },

  regenerate: (id: string): ApiToken | undefined => {
    const db = getDatabase();
    db.prepare("UPDATE api_tokens SET token = ? WHERE id = ?").run(generateToken(), id);
    return db.prepare("SELECT * FROM api_tokens WHERE id = ?").get(id) as ApiToken | undefined;
  },

  touch: (id: string): void => {
    getDatabase().prepare("UPDATE api_tokens SET last_used_at = ? WHERE id = ?").run(Date.now(), id);
  },

  delete: (id: string): void => {
    getDatabase().prepare("DELETE FROM api_tokens WHERE id = ?").run(id);
  }
};
