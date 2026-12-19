import type { ProfileTask } from "../../shared/ipc";

export interface TriggeredTask {
  task: ProfileTask;
  profileName: string;
}

const processing = new Set<string>();

/**
 * Check for due profile tasks, mark them triggered and fire the global
 * notification event. Safe to call from both the layout-level watcher and
 * the Tasks page; the module-level set prevents a task being triggered twice
 * while an update is in flight.
 */
export async function checkDueTasks(): Promise<TriggeredTask[]> {
  let all: ProfileTask[];
  try {
    all = await window.iris.tasks.list();
  } catch {
    return [];
  }
  const now = Date.now();
  const due = all.filter(
    (task) =>
      task.status === "upcoming" && task.due_at <= now && !processing.has(task.id)
  );
  if (due.length === 0) return [];

  let profileNames: Record<string, string> = {};
  try {
    const profiles = await window.iris.profiles.list(false);
    profileNames = Object.fromEntries(profiles.map((profile) => [profile.id, profile.name]));
  } catch {
    // Fall back to the generic label.
  }

  const triggered: TriggeredTask[] = [];
  for (const task of due) {
    processing.add(task.id);
    try {
      const updated = await window.iris.tasks.update(task.id, { status: "triggered" });
      const profileName = profileNames[task.profile_id] || "Profile";
      const body = `${profileName}${task.description ? ` — ${task.description}` : ""}`;
      window.dispatchEvent(
        new CustomEvent("iris:notify", {
          detail: {
            title: `Task: ${task.name}`,
            body,
            taskId: task.id,
            profileId: task.profile_id
          }
        })
      );
      triggered.push({
        task: updated ?? { ...task, status: "triggered" },
        profileName
      });
    } catch (error) {
      console.error("Failed to trigger task", error);
    } finally {
      processing.delete(task.id);
    }
  }
  return triggered;
}
