import React, { useEffect, useMemo, useState } from "react";
import { AlarmClock, CalendarDays, Clock, Loader2 } from "lucide-react";
import { Button, Field, Input, Modal, Textarea } from "../ui";
import { cn } from "../../lib/utils";
import type { ProfileTask } from "../../../shared/database";

const MAX_ACTIVE_TASKS = 10;
const HOUR_MS = 60 * 60 * 1000;

export interface TaskDialogProps {
  open: boolean;
  onClose: () => void;
  profileId: string;
  profileName: string;
  task?: ProfileTask;
  /** Optional: create the same task for several profiles at once. */
  profileIds?: string[];
  onSaved?: () => void;
}

const PRESETS: { label: string; ms: number }[] = [
  { label: "10m", ms: 10 * 60 * 1000 },
  { label: "1h", ms: HOUR_MS },
  { label: "1d", ms: 24 * HOUR_MS }
];

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function toDateInput(ts: number): string {
  const date = new Date(ts);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function toTimeInput(ts: number): string {
  const date = new Date(ts);
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function combineDateTime(dateValue: string, timeValue: string): number | null {
  if (!dateValue || !timeValue) return null;
  const parsed = new Date(`${dateValue}T${timeValue}`);
  const ts = parsed.getTime();
  return Number.isFinite(ts) ? ts : null;
}

function formatDue(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function TaskDialog({
  open,
  onClose,
  profileId,
  profileName,
  task,
  profileIds,
  onSaved
}: TaskDialogProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const targets = useMemo(() => {
    const ids = profileIds && profileIds.length > 0 ? profileIds : [profileId];
    return Array.from(new Set(ids));
  }, [profileId, profileIds]);

  const dueAt = combineDateTime(dueDate, dueTime);

  useEffect(() => {
    if (!open) return;
    const base = task?.due_at ?? Date.now() + HOUR_MS;
    setName(task?.name ?? "");
    setDescription(task?.description ?? "");
    setDueDate(toDateInput(base));
    setDueTime(toTimeInput(base));
    setError(null);
    setSaving(false);
  }, [open, task]);

  const applyPreset = (ms: number) => {
    const target = Date.now() + ms;
    setDueDate(toDateInput(target));
    setDueTime(toTimeInput(target));
    setError(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Task name is required.");
      return;
    }
    if (dueAt === null) {
      setError("Choose a due date and time.");
      return;
    }
    const isUnchanged = Boolean(task && dueAt === task.due_at);
    if (dueAt <= Date.now() && !isUnchanged) {
      setError("Due date must be in the future.");
      return;
    }

    setSaving(true);
    try {
      if (task) {
        const active = (await window.iris.tasks.list(task.profile_id)).filter(
          (item) => item.status !== "resolved" && item.id !== task.id
        );
        if (active.length >= MAX_ACTIVE_TASKS) {
          setError(`This profile already has ${MAX_ACTIVE_TASKS} active tasks. Resolve one first.`);
          return;
        }
        await window.iris.tasks.update(task.id, {
          name: trimmedName,
          description: description.trim() || undefined,
          due_at: dueAt
        });
      } else {
        const counts = await Promise.all(
          targets.map(async (id) => {
            const items = await window.iris.tasks.list(id);
            return items.filter((item) => item.status !== "resolved").length;
          })
        );
        const blocked = counts.findIndex((count) => count >= MAX_ACTIVE_TASKS);
        if (blocked !== -1) {
          const label = targets.length > 1 ? `Profile ${blocked + 1}` : profileName;
          setError(`${label} already has ${MAX_ACTIVE_TASKS} active tasks. Resolve one first.`);
          return;
        }
        for (const id of targets) {
          await window.iris.tasks.create({
            profile_id: id,
            name: trimmedName,
            description: description.trim() || undefined,
            due_at: dueAt
          });
        }
      }

      onSaved?.();
      onClose();
    } catch (err) {
      setError((err as Error).message || "Could not save the task.");
    } finally {
      setSaving(false);
    }
  };

  const title = task ? "Edit task" : "New task";
  const descriptionText =
    targets.length > 1 ? `${targets.length} profiles · ${profileName}` : profileName;

  return (
    <Modal isOpen={open} onClose={onClose} title={title} description={descriptionText} size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="Task name">
          <Input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="e.g. Check account health"
            maxLength={160}
          />
        </Field>

        <Field label="Description" hint="Optional context shown in the reminder.">
          <Textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What should be done when this reminder fires?"
            rows={3}
            className="min-h-[72px] bg-iris-bg-inset"
            maxLength={500}
          />
        </Field>

        <div className="rounded-lg border border-iris-border bg-iris-bg-inset/70 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-iris-text-dim">
              <AlarmClock className="h-3.5 w-3.5" />
              Due
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-iris-text-muted">
                After
              </span>
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => applyPreset(preset.ms)}
                  className="inline-flex h-6 items-center rounded-md border border-iris-border bg-iris-bg-raised px-2 text-[11px] font-medium text-iris-text-dim transition-colors hover:border-iris-border-light hover:bg-iris-bg-hover hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-1 text-[11px] text-iris-text-muted">
                <CalendarDays className="h-3 w-3" />
                Date
              </span>
              <Input
                type="date"
                value={dueDate}
                onChange={(event) => setDueDate(event.target.value)}
                className="bg-iris-bg-raised"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="inline-flex items-center gap-1 text-[11px] text-iris-text-muted">
                <Clock className="h-3 w-3" />
                Time
              </span>
              <Input
                type="time"
                value={dueTime}
                onChange={(event) => setDueTime(event.target.value)}
                className="bg-iris-bg-raised"
              />
            </label>
          </div>

          <p className={cn("mt-2 text-[11px]", dueAt === null ? "text-iris-text-muted" : "text-iris-text-dim")}>
            {dueAt === null ? "Pick a date and time to schedule this reminder." : `Reminds on ${formatDue(dueAt)}`}
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-md border border-iris-danger/35 bg-iris-danger-soft px-3 py-2 text-xs text-iris-danger"
          >
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {task ? "Save changes" : targets.length > 1 ? `Create ${targets.length} tasks` : "Create task"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
