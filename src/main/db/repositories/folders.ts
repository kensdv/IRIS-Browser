import { getDatabase } from "../index";
import type { Folder, CreateFolder, UpdateFolder } from "../../../shared/database";

export const foldersRepository = {
  list: (): Folder[] => {
    const db = getDatabase();
    const stmt = db.prepare("SELECT * FROM folders ORDER BY sort_order");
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
    const sortOrder = data.sort_order ?? (db.prepare("SELECT MAX(sort_order) as max FROM folders").get() as { max: number | null }).max ?? 0;
    
    const stmt = db.prepare(`
      INSERT INTO folders (id, name, color, sort_order, allow_move_without_access)
      VALUES (?, ?, ?, ?, ?)
    `);
    stmt.run(id, data.name, data.color || "#6366f1", sortOrder, data.allow_move_without_access ?? 0);
    
    return foldersRepository.getById(id)!;
  },

  update: (id: string, data: UpdateFolder): Folder | undefined => {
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
    if (data.sort_order !== undefined) {
      updates.push("sort_order = ?");
      params.push(data.sort_order);
    }
    if (data.allow_move_without_access !== undefined) {
      updates.push("allow_move_without_access = ?");
      params.push(data.allow_move_without_access);
    }

    if (updates.length === 0) return foldersRepository.getById(id);

    params.push(id);
    const stmt = db.prepare(`UPDATE folders SET ${updates.join(", ")} WHERE id = ?`);
    stmt.run(...params);
    
    return foldersRepository.getById(id);
  },

  delete: (id: string): void => {
    const db = getDatabase();
    const stmt = db.prepare("DELETE FROM folders WHERE id = ?");
    stmt.run(id);
    
    // Remove folder_id from profiles in this folder
    db.prepare("UPDATE profiles SET folder_id = NULL WHERE folder_id = ?").run(id);
  },

  reorder: (folderIds: string[]): void => {
    const db = getDatabase();
    folderIds.forEach((id, index) => {
      db.prepare("UPDATE folders SET sort_order = ? WHERE id = ?").run(index, id);
    });
  }
};
