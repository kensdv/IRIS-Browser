import { getDatabase } from "../index";
import type { Proxy, CreateProxy, UpdateProxy } from "../../../shared/database";

export const proxiesRepository = {
  list: (): Proxy[] => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT * FROM proxies ORDER BY label");
    return stmt.all() as Proxy[];
  },

  getById: (id: string): Proxy | undefined => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT * FROM proxies WHERE id = ?");
    return stmt.get(id) as Proxy | undefined;
  },

  create: (data: CreateProxy): Proxy => {
    const db = getDatabase();
    const id = crypto.randomUUID();

    const stmt = db.prepare(`
      INSERT INTO proxies (id, label, type, host, port, username, password, last_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'unknown')
    `);

    stmt.run(
      id,
      data.label,
      data.type,
      data.host,
      data.port,
      data.username || null,
      data.password || null
    );

    return proxiesRepository.getById(id)!;
  },

  update: (id: string, data: UpdateProxy): Proxy | undefined => {
    const db = getDatabase();

    const updates: string[] = [];
    const values: any[] = [];

    if (data.label !== undefined) {
      updates.push("label = ?");
      values.push(data.label);
    }
    if (data.type !== undefined) {
      updates.push("type = ?");
      values.push(data.type);
    }
    if (data.host !== undefined) {
      updates.push("host = ?");
      values.push(data.host);
    }
    if (data.port !== undefined) {
      updates.push("port = ?");
      values.push(data.port);
    }
    if (data.username !== undefined) {
      updates.push("username = ?");
      values.push(data.username);
    }
    if (data.password !== undefined) {
      updates.push("password = ?");
      values.push(data.password);
    }

    if (updates.length > 0) {
      values.push(id);
      const stmt = db.prepare(`UPDATE proxies SET ${updates.join(", ")} WHERE id = ?`);
      stmt.run(...values);
    }

    return proxiesRepository.getById(id);
  },

  delete: (id: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("DELETE FROM proxies WHERE id = ?");
    stmt.run(id);
  },

  updateStatus: (id: string, status: Proxy["last_status"]): void => {
    const db = getDatabase();
    const stmt = db.prepare(
      "UPDATE proxies SET last_status = ?, last_checked_at = ? WHERE id = ?"
    );
    stmt.run(status, Date.now(), id);
  }
};
