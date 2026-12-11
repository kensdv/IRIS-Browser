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
    stmt.run(id, data.name, data.color || "#6366f1");
    
    return tagsRepository.getById(id)!;
  },

  update: (id: string, data: UpdateTag): Tag | undefined => {
    const db = getDatabase();
    const updates: string[] = [];
    const params: any[] = [];

    if (data.name !== undefined) {
      updates.push("name = ?");
      params.push(data.name);
    }
    if (data.color !== undefined) {
      updates.push("color = ?");
      params.push(data.color);
    }

    if (updates.length === 0) return tagsRepository.getById(id);

    params.push(id);
    const stmt = db.prepare(`UPDATE tags SET ${updates.join(", ")} WHERE id = ?`);
    stmt.run(...params);
    
    return tagsRepository.getById(id);
  },

  delete: (id: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("DELETE FROM tags WHERE id = ?");
    stmt.run(id);
    
    // Remove from profile_tags
    db.prepare("DELETE FROM profile_tags WHERE tag_id = ?").run(id);
  },

  getUsage: (id: string): number => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT COUNT(*) as count FROM profile_tags WHERE tag_id = ?");
    const result = stmt.get(id) as { count: number };
    return result.count;
  }
};
