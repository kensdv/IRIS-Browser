import React from "react";
import { cn } from "../../lib/utils";
import type { ProfileTask } from "../../../shared/database";

export interface TaskCounts {
  upcoming: number;
  triggered: number;
  resolved: number;
}

const EMPTY_COUNTS: TaskCounts = { upcoming: 0, triggered: 0, resolved: 0 };

interface TaskBadgesProps {
  counts?: TaskCounts | null;
  className?: string;
  /** Render zero-count chips too (default: only non-zero chips). */
  showZero?: boolean;
}

const CHIPS: {
  key: keyof TaskCounts;
  label: string;
  short: string;
  dot: string;
  classes: string;
}[] = [
  {
    key: "triggered",
    label: "triggered",
    short: "triggered",
    dot: "bg-iris-warn",
    classes: "border-iris-warn/35 bg-iris-warn-soft text-iris-warn"
  },
  {
    key: "upcoming",
    label: "upcoming",
    short: "upcoming",
    dot: "bg-iris-accent",
    classes: "border-iris-accent/30 bg-iris-accent-soft text-iris-accent"
  },
  {
    key: "resolved",
    label: "resolved",
    short: "resolved",
    dot: "bg-iris-success",
    classes: "border-iris-success/30 bg-iris-success-soft text-iris-success"
  }
];

/**
 * Compact reminder counters for a single profile. Used by the Profiles table
 * and the Tasks page. Renders nothing when the profile has no tasks.
 */
export function TaskBadges({ counts, className, showZero = false }: TaskBadgesProps) {
  const safe = counts ?? EMPTY_COUNTS;
  const total = safe.upcoming + safe.triggered + safe.resolved;
  if (total === 0 && !showZero) return null;

  return (
    <div className={cn("flex flex-wrap items-center gap-1", className)}>
      {CHIPS.map((chip) => {
        const count = safe[chip.key];
        if (count === 0 && !showZero) return null;
        return (
          <span
            key={chip.key}
            title={`${count} ${chip.label} task${count === 1 ? "" : "s"}`}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-medium leading-4",
              chip.classes,
              count === 0 && "opacity-60"
            )}
          >
            <span className={cn("h-1.5 w-1.5 rounded-full", chip.dot)} />
            <span className="tabular-nums">{count}</span>
            <span>{chip.short}</span>
          </span>
        );
      })}
    </div>
  );
}

const STATUS_META: Record<ProfileTask["status"], { label: string; classes: string; dot: string }> = {
  upcoming: {
    label: "Upcoming",
    classes: "border-iris-accent/30 bg-iris-accent-soft text-iris-accent",
    dot: "bg-iris-accent"
  },
  triggered: {
    label: "Triggered",
    classes: "border-iris-warn/35 bg-iris-warn-soft text-iris-warn",
    dot: "bg-iris-warn"
  },
  resolved: {
    label: "Resolved",
    classes: "border-iris-success/30 bg-iris-success-soft text-iris-success",
    dot: "bg-iris-success"
  }
};

export function TaskStatusBadge({
  status,
  className
}: {
  status: ProfileTask["status"];
  className?: string;
}) {
  const meta = STATUS_META[status] ?? STATUS_META.upcoming;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-4",
        meta.classes,
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", meta.dot)} />
      {meta.label}
    </span>
  );
}

/** Build counts from a task list (client-side helper). */
export function taskCountsFromTasks(tasks: ProfileTask[]): TaskCounts {
  const counts: TaskCounts = { upcoming: 0, triggered: 0, resolved: 0 };
  for (const task of tasks) {
    if (task.status in counts) counts[task.status] += 1;
  }
  return counts;
}
