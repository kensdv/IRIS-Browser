import { getDatabase } from "../index";
import type { Folder, CreateFolder, UpdateFolder } from "../../../shared/database";

export const foldersRepository = {
  list: (): Folder[] => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT * FROM folders ORDER BY sort_order, name");
    return stmt.all() as Folder[];
  },

  getById: (id: string): Folder | undefined => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT * FROM folders WHERE id = ?");
    return stmt.get(id) as Folder | undefined;
  },

  create: (data: CreateFolder): Folder => {
    const db = getDatabase();
    const id = crypto.randomUUID();

    const stmt = db.prepare(`
      INSERT INTO folders (id, name, color, sort_order)
      VALUES (?, ?, ?, ?)
    `);

    stmt.run(
      id,
      data.name,
      data.color || "#8B2E3E",
      data.sort_order ?? 0
    );

    return foldersRepository.getById(id)!;
  },

  update: (id: string, data: UpdateFolder): Folder | undefined => {
    const db = getDatabase();

    const updates: string[] = [];
    const values: any[] = [];

    if (data.name !== undefined) {
      updates.push("name = ?");
      values.push(data.name);
    }
    if (data.color !== undefined) {
      updates.push("color = ?");
      values.push(data.color);
    }
    if (data.sort_order !== undefined) {
      updates.push("sort_order = ?");
      values.push(data.sort_order);
    }

    if (updates.length > 0) {
      values.push(id);
      const stmt = db.prepare(`UPDATE folders SET ${updates.join(", ")} WHERE id = ?`);
      stmt.run(...values);
    }

    return foldersRepository.getById(id);
  },

  delete: (id: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("DELETE FROM folders WHERE id = ?");
    stmt.run(id);
  }
};
