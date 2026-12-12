import { getDatabase } from "../index";
import type { TeamMember, Workspace } from "../../../shared/database";

export const teamRepository = {
  listMembers: (): TeamMember[] =>
    getDatabase().prepare("SELECT * FROM team_members ORDER BY created_at ASC").all() as TeamMember[],

  createMember: (data: { email: string; role?: "master" | "member"; status?: TeamMember["status"]; folder_ids_json?: string; permissions_json?: string }): TeamMember => {
    const db = getDatabase();
    const id = crypto.randomUUID();
    db.prepare(`
      INSERT INTO team_members (id, email, role, status, folder_ids_json, permissions_json, created_at, joined_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      data.email,
      data.role || "member",
      data.status || "invited",
      data.folder_ids_json ?? null,
      data.permissions_json ?? null,
      Date.now(),
      data.status === "active" ? Date.now() : null
    );
    return db.prepare("SELECT * FROM team_members WHERE id = ?").get(id) as TeamMember;
  },

  updateMember: (id: string, data: Partial<TeamMember>): TeamMember | undefined => {
    const db = getDatabase();
    const updates: string[] = [];
    const values: any[] = [];
    for (const column of ["email", "role", "status", "folder_ids_json", "permissions_json"] as const) {
      if (Object.prototype.hasOwnProperty.call(data, column)) {
        updates.push(`${column} = ?`);
        values.push((data as Record<string, unknown>)[column] ?? null);
      }
    }
    if (updates.length) {
      values.push(id);
      db.prepare(`UPDATE team_members SET ${updates.join(", ")} WHERE id = ?`).run(...values);
    }
    return db.prepare("SELECT * FROM team_members WHERE id = ?").get(id) as TeamMember | undefined;
  },

  deleteMember: (id: string): void => {
    getDatabase().prepare("DELETE FROM team_members WHERE id = ?").run(id);
  },

  listWorkspaces: (): Workspace[] =>
    getDatabase().prepare("SELECT * FROM workspaces ORDER BY created_at ASC").all() as Workspace[],

  createWorkspace: (data: { email: string; label: string; active?: boolean }): Workspace => {
    const db = getDatabase();
    const id = crypto.randomUUID();
    db.prepare("INSERT INTO workspaces (id, email, label, active, created_at) VALUES (?, ?, ?, ?, ?)").run(
      id,
      data.email,
      data.label,
      data.active ? 1 : 0,
      Date.now()
    );
    return db.prepare("SELECT * FROM workspaces WHERE id = ?").get(id) as Workspace;
  },

  activateWorkspace: (id: string): void => {
    const db = getDatabase();
    db.prepare("UPDATE workspaces SET active = 0").run();
    db.prepare("UPDATE workspaces SET active = 1 WHERE id = ?").run(id);
  },

  deleteWorkspace: (id: string): void => {
    getDatabase().prepare("DELETE FROM workspaces WHERE id = ?").run(id);
  }
};
