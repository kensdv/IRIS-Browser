import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlarmClock,
  BellRing,
  Check,
  CheckCircle2,
  ListChecks,
  Plus,
  Search,
  Users,
  X
} from "lucide-react";
import {
  Button,
  Checkbox,
  EmptyState,
  IconButton,
  Input,
  Modal,
  PageHeader,
  SegmentedControl
} from "../components/ui";
import { useToast } from "../components/ToastHost";
import { TaskDialog } from "../components/tasks/TaskDialog";
import { TaskList } from "../components/tasks/TaskList";
import { cn } from "../lib/utils";
import type { Profile, ProfileTask } from "../../shared/ipc";

type TaskFilter = "all" | ProfileTask["status"];

const HOUR_MS = 60 * 60 * 1000;
const MAX_ACTIVE_TASKS = 10;
const POLL_MS = 30 * 1000;

interface Reminder {
  task: ProfileTask;
  profileName: string;
}

interface PickerProps {
  open: boolean;
  mode: "single" | "bulk";
  profiles: Profile[];
  onClose: () => void;
  onConfirm: (profileIds: string[]) => void;
}

function ProfilePickerModal({ open, mode, profiles, onClose, onConfirm }: PickerProps) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setSelected(new Set());
  }, [open]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return profiles;
    return profiles.filter((profile) => profile.name.toLowerCase().includes(needle));
  }, [profiles, query]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (mode === "single") {
        next.clear();
        next.add(id);
      } else if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const allSelected = filtered.length > 0 && filtered.every((profile) => selected.has(profile.id));

  return (
    <Modal
      isOpen={open}
      onClose={onClose}
      title={mode === "bulk" ? "Create tasks for profiles" : "Choose a profile"}
      description={
        mode === "bulk"
          ? "Select one or more profiles. The same reminder will be created for each."
          : "Pick the profile this reminder belongs to."
      }
      size="lg"
    >
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-iris-text-muted" />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search profiles..."
            className="pl-8"
          />
        </div>

        {mode === "bulk" && (
          <div className="flex items-center gap-2 px-0.5 text-[11px] text-iris-text-dim">
            <Checkbox
              checked={allSelected}
              onChange={(event) =>
                setSelected(
                  event.target.checked
                    ? new Set<string>(filtered.map((profile) => profile.id))
                    : new Set<string>()
                )
              }
              label="Select all"
              aria-label="Select all profiles"
            />
            <span className="ml-auto text-iris-text-muted">{selected.size} selected</span>
          </div>
        )}

        <div className="iris-scroll max-h-[320px] space-y-1 overflow-y-auto rounded-lg border border-iris-border bg-iris-bg-inset/50 p-1.5">
          {filtered.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-iris-text-muted">No profiles match.</div>
          ) : (
            filtered.map((profile) => {
              const active = selected.has(profile.id);
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => toggle(profile.id)}
                  aria-pressed={active}
                  className={cn(
                    "flex w-full items-center gap-2.5 rounded-md border px-2.5 py-2 text-left transition-colors",
                    active
                      ? "border-iris-accent/40 bg-iris-accent-soft"
                      : "border-transparent hover:border-iris-border hover:bg-iris-bg-hover"
                  )}
                >
                  <span
                    className={cn(
                      "grid h-4 w-4 shrink-0 place-items-center rounded border",
                      active
                        ? "border-iris-accent bg-iris-accent text-iris-accent-ink"
                        : "border-iris-border bg-iris-bg-base"
                    )}
                    aria-hidden="true"
                  >
                    {active && <Check className="h-3 w-3" />}
                  </span>
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md border border-iris-border bg-iris-bg-base text-[10px] font-semibold uppercase text-iris-text-dim">
                    {profile.name.slice(0, 2)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[13px] text-iris-text">{profile.name}</span>
                  <span className="text-[10px] uppercase tracking-[0.1em] text-iris-text-muted">
                    {profile.status}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => onConfirm(Array.from(selected))}
            disabled={selected.size === 0 || (mode === "single" && selected.size !== 1)}
          >
            Continue
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function Tasks() {
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [tasks, setTasks] = useState<ProfileTask[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<TaskFilter>("all");
  const [search, setSearch] = useState("");

  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerMode, setPickerMode] = useState<"single" | "bulk">("single");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogProfile, setDialogProfile] = useState<{ id: string; name: string } | null>(null);
  const [dialogProfileIds, setDialogProfileIds] = useState<string[] | undefined>();
  const [editingTask, setEditingTask] = useState<ProfileTask | undefined>();

  const [reminders, setReminders] = useState<Reminder[]>([]);

  const profileNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const profile of profiles) map[profile.id] = profile.name;
    return map;
  }, [profiles]);

  const profilesRef = useRef<Record<string, string>>({});
  useEffect(() => {
    profilesRef.current = profileNames;
  }, [profileNames]);

  const load = useCallback(async () => {
    try {
      const [taskList, profileList] = await Promise.all([
        window.iris.tasks.list(),
        window.iris.profiles.list(false)
      ]);
      setTasks(taskList);
      setProfiles(profileList);
    } catch (error) {
      console.error("Failed to load tasks", error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const onDataChanged = () => load();
    window.addEventListener("iris:data-changed", onDataChanged);
    window.addEventListener("iris:tasks-changed", onDataChanged);
    return () => {
      window.removeEventListener("iris:data-changed", onDataChanged);
      window.removeEventListener("iris:tasks-changed", onDataChanged);
    };
  }, [load]);

  /* ------------------------------------------------------------------ */
  /* Reminder engine: poll every 30s and trigger due tasks              */
  /* ------------------------------------------------------------------ */

  const processingRef = useRef<Set<string>>(new Set());

  const checkDue = useCallback(async () => {
    let all: ProfileTask[];
    try {
      all = await window.iris.tasks.list();
    } catch {
      return;
    }
    const now = Date.now();
    const due = all.filter(
      (task) =>
        task.status === "upcoming" && task.due_at <= now && !processingRef.current.has(task.id)
    );
    if (due.length === 0) return;

    let triggered = false;
    for (const task of due) {
      processingRef.current.add(task.id);
      try {
        const updated = await window.iris.tasks.update(task.id, { status: "triggered" });
        const profileName = profilesRef.current[task.profile_id] || "Profile";
        const body = `${profileName}${task.description ? ` — ${task.description}` : ""}`;
        showToast("warning", `Task: ${task.name}`);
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
        setReminders((prev) =>
          prev.some((reminder) => reminder.task.id === task.id)
            ? prev
            : [...prev, { task: updated ?? { ...task, status: "triggered" }, profileName }]
        );
        triggered = true;
      } catch (error) {
        console.error("Failed to trigger task", error);
      } finally {
        processingRef.current.delete(task.id);
      }
    }
    if (triggered) await load();
  }, [load, showToast]);

  useEffect(() => {
    checkDue();
    const interval = window.setInterval(checkDue, POLL_MS);
    return () => window.clearInterval(interval);
  }, [checkDue]);

  /* ------------------------------------------------------------------ */
  /* Actions                                                            */
  /* ------------------------------------------------------------------ */

  const openNewTask = () => {
    setPickerMode("single");
    setPickerOpen(true);
  };

  const openBulkCreate = () => {
    setPickerMode("bulk");
    setPickerOpen(true);
  };

  const handlePickerConfirm = (profileIds: string[]) => {
    if (profileIds.length === 0) return;
    setPickerOpen(false);
    setEditingTask(undefined);
    setDialogProfileIds(profileIds.length > 1 ? profileIds : undefined);
    setDialogProfile({
      id: profileIds[0],
      name:
        profileIds.length > 1
          ? `${profileIds.length} profiles`
          : profileNames[profileIds[0]] || "Profile"
    });
    setDialogOpen(true);
  };

  const handleEdit = (task: ProfileTask) => {
    setEditingTask(task);
    setDialogProfileIds(undefined);
    setDialogProfile({
      id: task.profile_id,
      name: profileNames[task.profile_id] || "Profile"
    });
    setDialogOpen(true);
  };

  const closeDialog = () => {
    setDialogOpen(false);
    setEditingTask(undefined);
    setDialogProfileIds(undefined);
  };

  const handleResolve = async (task: ProfileTask) => {
    try {
      await window.iris.tasks.resolve(task.id);
      setReminders((prev) => prev.filter((reminder) => reminder.task.id !== task.id));
      await load();
    } catch (error) {
      showToast("error", `Could not resolve task: ${(error as Error).message}`);
    }
  };

  const handleDuplicate = async (task: ProfileTask) => {
    try {
      const active = (await window.iris.tasks.list(task.profile_id)).filter(
        (item) => item.status !== "resolved"
      );
      if (active.length >= MAX_ACTIVE_TASKS) {
        showToast("error", `This profile already has ${MAX_ACTIVE_TASKS} active tasks.`);
        return;
      }
      const due = task.due_at > Date.now() ? task.due_at : Date.now() + HOUR_MS;
      await window.iris.tasks.create({
        profile_id: task.profile_id,
        name: task.name,
        description: task.description,
        due_at: due
      });
      showToast("success", "Task duplicated");
      await load();
    } catch (error) {
      showToast("error", `Could not duplicate task: ${(error as Error).message}`);
    }
  };

  const handleDelete = async (task: ProfileTask) => {
    if (!window.confirm(`Delete task "${task.name}"?`)) return;
    try {
      await window.iris.tasks.delete(task.id);
      setReminders((prev) => prev.filter((reminder) => reminder.task.id !== task.id));
      showToast("success", "Task deleted");
      await load();
    } catch (error) {
      showToast("error", `Could not delete task: ${(error as Error).message}`);
    }
  };

  const handleSnooze = async (task: ProfileTask) => {
    try {
      await window.iris.tasks.update(task.id, {
        due_at: Date.now() + HOUR_MS,
        status: "upcoming"
      });
      setReminders((prev) => prev.filter((reminder) => reminder.task.id !== task.id));
      showToast("info", "Reminder postponed for 1 hour");
      await load();
    } catch (error) {
      showToast("error", `Could not postpone reminder: ${(error as Error).message}`);
    }
  };

  const handleShow = (task: ProfileTask) => {
    const profileName = profileNames[task.profile_id];
    const query = new URLSearchParams({ task: "triggered" });
    if (profileName) query.set("profile", profileName);
    navigate(`/profiles?${query.toString()}`);
  };

  /* ------------------------------------------------------------------ */
  /* Derived data                                                       */
  /* ------------------------------------------------------------------ */

  const counts = useMemo(
    () => ({
      all: tasks.length,
      upcoming: tasks.filter((task) => task.status === "upcoming").length,
      triggered: tasks.filter((task) => task.status === "triggered").length,
      resolved: tasks.filter((task) => task.status === "resolved").length
    }),
    [tasks]
  );

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return tasks.filter((task) => {
      if (filter !== "all" && task.status !== filter) return false;
      if (!needle) return true;
      const profileName = profileNames[task.profile_id] || "";
      return (
        task.name.toLowerCase().includes(needle) ||
        (task.description || "").toLowerCase().includes(needle) ||
        profileName.toLowerCase().includes(needle)
      );
    });
  }, [tasks, filter, search, profileNames]);

  const filterOptions: { value: TaskFilter; label: string }[] = [
    { value: "all", label: `All (${counts.all})` },
    { value: "upcoming", label: `Upcoming (${counts.upcoming})` },
    { value: "triggered", label: `Triggered (${counts.triggered})` },
    { value: "resolved", label: `Resolved (${counts.resolved})` }
  ];

  return (
    <>
      <div className="flex h-full min-h-0 flex-col">
        <div className="shrink-0 border-b border-iris-border bg-iris-bg-base/50 px-5 pb-3 pt-4">
          <PageHeader
            eyebrow="Automation"
            title="Tasks"
            subtitle={`${counts.upcoming} upcoming · ${counts.triggered} triggered · ${counts.resolved} resolved`}
            actions={
              <>
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-iris-text-muted" />
                  <Input
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Search tasks or profiles..."
                    className="h-8 w-60 pl-8"
                  />
                </div>
                <Button variant="secondary" onClick={openBulkCreate} disabled={profiles.length === 0}>
                  <Users className="h-4 w-4" />
                  Bulk create
                </Button>
                <Button onClick={openNewTask} disabled={profiles.length === 0}>
                  <Plus className="h-4 w-4" />
                  New task
                </Button>
              </>
            }
          />
        </div>

        <div className="shrink-0 border-b border-iris-border bg-iris-bg-base/30 px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <SegmentedControl
              value={filter}
              onChange={setFilter}
              ariaLabel="Filter tasks by status"
              options={filterOptions}
            />
            <span className="ml-auto text-[11px] text-iris-text-muted">
              Reminders check every 30 seconds
            </span>
          </div>
        </div>

        <div className="iris-scroll flex-1 overflow-y-auto p-5">
          {reminders.length > 0 && (
            <div className="mb-3 space-y-2">
              {reminders.map(({ task, profileName }) => (
                <div
                  key={task.id}
                  className="iris-animate-in flex flex-wrap items-center gap-2 rounded-lg border border-iris-warn/40 bg-iris-warn-soft px-3 py-2"
                >
                  <BellRing className="h-4 w-4 shrink-0 text-iris-warn" />
                  <div className="min-w-0 flex-1">
                    <span className="text-[13px] font-semibold text-iris-text">Task: {task.name}</span>
                    <span className="ml-2 text-xs text-iris-text-dim">
                      {profileName}
                      {task.description ? ` — ${task.description}` : ""}
                    </span>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => handleShow(task)}>
                    Show
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => handleSnooze(task)}>
                    Remind me later
                  </Button>
                  <IconButton
                    label="Dismiss reminder"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setReminders((prev) => prev.filter((reminder) => reminder.task.id !== task.id))
                    }
                  >
                    <X className="h-3.5 w-3.5" />
                  </IconButton>
                </div>
              ))}
            </div>
          )}

          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, index) => (
                <div
                  key={index}
                  className="h-11 animate-pulse rounded-lg border border-iris-border bg-iris-bg-raised/60"
                />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <EmptyState
              title={tasks.length === 0 ? "No reminders yet" : "No matching tasks"}
              description={
                tasks.length === 0
                  ? "Schedule a reminder for a profile and it will surface here when it is due."
                  : "Try a different status filter or clear the search."
              }
              icon={<ListChecks className="h-8 w-8 text-iris-accent" />}
              action={
                tasks.length === 0 ? (
                  <>
                    <Button onClick={openNewTask} disabled={profiles.length === 0}>
                      <Plus className="h-4 w-4" />
                      New task
                    </Button>
                    <Button variant="secondary" onClick={openBulkCreate} disabled={profiles.length === 0}>
                      <Users className="h-4 w-4" />
                      Bulk create
                    </Button>
                  </>
                ) : (
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setFilter("all");
                      setSearch("");
                    }}
                  >
                    Clear filters
                  </Button>
                )
              }
              bullets={[
                { icon: <AlarmClock className="h-3.5 w-3.5" />, text: "Schedule reminders per profile" },
                { icon: <BellRing className="h-3.5 w-3.5" />, text: "Get notified when a task is due" },
                { icon: <CheckCircle2 className="h-3.5 w-3.5" />, text: "Resolve tasks when finished" }
              ]}
            />
          ) : (
            <TaskList
              tasks={filtered}
              profileNames={profileNames}
              onResolve={handleResolve}
              onEdit={handleEdit}
              onDuplicate={handleDuplicate}
              onDelete={handleDelete}
            />
          )}
        </div>
      </div>

      <ProfilePickerModal
        open={pickerOpen}
        mode={pickerMode}
        profiles={profiles}
        onClose={() => setPickerOpen(false)}
        onConfirm={handlePickerConfirm}
      />

      {dialogProfile && (
        <TaskDialog
          open={dialogOpen}
          onClose={closeDialog}
          profileId={dialogProfile.id}
          profileName={dialogProfile.name}
          profileIds={dialogProfileIds}
          task={editingTask}
          onSaved={load}
        />
      )}
    </>
  );
}
