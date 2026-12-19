import { getDatabase } from "../index";
import type { ProfileTask, CreateTask } from "../../../shared/database";

export const tasksRepository = {
  list: (profileId?: string): ProfileTask[] => {
    const db = getDatabase();
    if (profileId) {
      return db.prepare("SELECT * FROM tasks WHERE profile_id = ? ORDER BY due_at ASC").all(profileId) as ProfileTask[];
    }
    return db.prepare("SELECT * FROM tasks ORDER BY due_at ASC").all() as ProfileTask[];
  },

  getById: (id: string): ProfileTask | undefined =>
    getDatabase().prepare("SELECT * FROM tasks WHERE id = ?").get(id) as ProfileTask | undefined,

  create: (data: CreateTask): ProfileTask => {
    const db = getDatabase();
    const id = crypto.randomUUID();
    db.prepare(`
      INSERT INTO tasks (id, profile_id, name, description, due_at, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'upcoming', ?)
    `).run(id, data.profile_id, data.name, data.description ?? null, data.due_at, Date.now());
    return tasksRepository.getById(id)!;
  },

  update: (id: string, data: Partial<CreateTask> & { status?: ProfileTask["status"] }): ProfileTask | undefined => {
    const db = getDatabase();
    const updates: string[] = [];
    const values: any[] = [];
    for (const column of ["name", "description", "due_at", "status"] as const) {
      if (Object.prototype.hasOwnProperty.call(data, column)) {
        updates.push(`${column} = ?`);
        values.push((data as Record<string, unknown>)[column] ?? null);
      }
    }
    if (data.status === "resolved") {
      updates.push("resolved_at = ?");
      values.push(Date.now());
    } else if (data.status === "upcoming" || data.status === "triggered") {
      updates.push("resolved_at = NULL");
    }
    if (updates.length) {
      values.push(id);
      db.prepare(`UPDATE tasks SET ${updates.join(", ")} WHERE id = ?`).run(...values);
    }
    return tasksRepository.getById(id);
  },

  resolve: (id: string): void => {
    getDatabase().prepare("UPDATE tasks SET status = 'resolved', resolved_at = ? WHERE id = ?").run(Date.now(), id);
  },

  triggerDue: (now = Date.now()): ProfileTask[] => {
    const db = getDatabase();
    const due = db.prepare("SELECT * FROM tasks WHERE status = 'upcoming' AND due_at <= ?").all(now) as ProfileTask[];
    const stmt = db.prepare("UPDATE tasks SET status = 'triggered' WHERE id = ?");
    for (const task of due) stmt.run(task.id);
    return due;
  },

  delete: (id: string): void => {
    getDatabase().prepare("DELETE FROM tasks WHERE id = ?").run(id);
  },

  countsByProfile: (): Record<string, { upcoming: number; triggered: number; resolved: number }> => {
    const db = getDatabase();
    const rows = db.prepare("SELECT profile_id, status, COUNT(*) as count FROM tasks GROUP BY profile_id, status").all() as { profile_id: string; status: string; count: number }[];
    const result: Record<string, { upcoming: number; triggered: number; resolved: number }> = {};
    for (const row of rows) {
      result[row.profile_id] ||= { upcoming: 0, triggered: 0, resolved: 0 };
      if (row.status === "upcoming" || row.status === "triggered" || row.status === "resolved") {
        result[row.profile_id][row.status] = row.count;
      }
    }
    return result;
  }
};
