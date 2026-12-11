import { getDatabase } from "../index";
import type { Tag, CreateTag, UpdateTag } from "../../../shared/database";

export const tagsRepository = {
  list: (): Tag[] => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT * FROM tags ORDER BY name");
    return stmt.all() as Tag[];
  },

  getById: (id: string): Tag | undefined => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT * FROM tags WHERE id = ?");
    return stmt.get(id) as Tag | undefined;
  },

  create: (data: CreateTag): Tag => {
    const db = getDatabase();
    const id = crypto.randomUUID();

    const stmt = db.prepare(`
      INSERT INTO tags (id, name, color)
      VALUES (?, ?, ?)
    `);

    stmt.run(id, data.name, data.color || "#D4AF37");

    return tagsRepository.getById(id)!;
  },

  update: (id: string, data: UpdateTag): Tag | undefined => {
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

    if (updates.length > 0) {
      values.push(id);
      const stmt = db.prepare(`UPDATE tags SET ${updates.join(", ")} WHERE id = ?`);
      stmt.run(...values);
    }

    return tagsRepository.getById(id);
  },

  delete: (id: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("DELETE FROM tags WHERE id = ?");
    stmt.run(id);
  }
};
