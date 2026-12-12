import React from "react";
import { Check, Copy, Pencil, Trash2 } from "lucide-react";
import { Checkbox, IconButton } from "../ui";
import { cn } from "../../lib/utils";
import { TaskStatusBadge } from "./TaskBadges";
import type { ProfileTask } from "../../../shared/database";

export interface TaskListProps {
  tasks: ProfileTask[];
  profileNames: Record<string, string>;
  onResolve: (task: ProfileTask) => void;
  onEdit: (task: ProfileTask) => void;
  onDuplicate: (task: ProfileTask) => void;
  onDelete: (task: ProfileTask) => void;
  className?: string;
}

function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

export function TaskList({
  tasks,
  profileNames,
  onResolve,
  onEdit,
  onDuplicate,
  onDelete,
  className
}: TaskListProps) {
  return (
    <div
      className={cn(
        "overflow-x-auto rounded-lg border border-iris-border bg-iris-bg-raised shadow-card",
        className
      )}
    >
      <table className="w-full min-w-[860px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-iris-border bg-iris-bg-inset/70 text-[10px] uppercase tracking-[0.12em] text-iris-text-muted">
            <th className="w-10 px-3 py-2.5 font-semibold">
              <span className="sr-only">Resolve</span>
            </th>
            <th className="px-3 py-2.5 font-semibold">Profile</th>
            <th className="px-3 py-2.5 font-semibold">Task</th>
            <th className="px-3 py-2.5 font-semibold">Description</th>
            <th className="w-40 px-3 py-2.5 font-semibold">Due</th>
            <th className="w-28 px-3 py-2.5 font-semibold">Status</th>
            <th className="w-28 px-3 py-2.5 text-right font-semibold">Actions</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((task) => {
            const resolved = task.status === "resolved";
            const overdue = task.status === "upcoming" && task.due_at <= Date.now();
            return (
              <tr
                key={task.id}
                className={cn(
                  "border-b border-iris-border/70 transition-colors last:border-b-0 hover:bg-iris-bg-hover/50",
                  resolved && "opacity-70"
                )}
              >
                <td className="px-3 py-2.5 align-top">
                  <Checkbox
                    checked={resolved}
                    onChange={() => {
                      if (!resolved) onResolve(task);
                    }}
                    aria-label={resolved ? `${task.name} resolved` : `Resolve ${task.name}`}
                  />
                </td>
                <td className="px-3 py-2.5 align-top">
                  <div className="flex items-center gap-2">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md border border-iris-border bg-iris-bg-inset text-[10px] font-semibold uppercase text-iris-text-dim">
                      {(profileNames[task.profile_id] || "?").slice(0, 2)}
                    </span>
                    <span className="max-w-[180px] truncate text-[13px] font-medium text-iris-text">
                      {profileNames[task.profile_id] || "Unknown profile"}
                    </span>
                  </div>
                </td>
                <td className="px-3 py-2.5 align-top">
                  <div className="max-w-[220px] truncate text-[13px] font-medium text-iris-text" title={task.name}>
                    {task.name}
                  </div>
                </td>
                <td className="px-3 py-2.5 align-top">
                  <div
                    className="max-w-[260px] truncate text-[12px] text-iris-text-dim"
                    title={task.description || ""}
                  >
                    {task.description || <span className="text-iris-text-muted">—</span>}
                  </div>
                </td>
                <td className="px-3 py-2.5 align-top">
                  <div className={cn("text-[12px] font-medium", overdue ? "text-iris-danger" : "text-iris-text")}>
                    {formatDate(task.due_at)}
                  </div>
                  <div className={cn("text-[11px]", overdue ? "text-iris-danger/80" : "text-iris-text-muted")}>
                    {formatTime(task.due_at)}
                    {overdue && " · overdue"}
                  </div>
                </td>
                <td className="px-3 py-2.5 align-top">
                  <TaskStatusBadge status={task.status} />
                </td>
                <td className="px-3 py-2.5 align-top">
                  <div className="flex items-center justify-end gap-0.5">
                    <IconButton label={`Edit ${task.name}`} variant="ghost" size="sm" onClick={() => onEdit(task)}>
                      <Pencil className="h-3.5 w-3.5" />
                    </IconButton>
                    <IconButton
                      label={`Duplicate ${task.name}`}
                      variant="ghost"
                      size="sm"
                      onClick={() => onDuplicate(task)}
                    >
                      <Copy className="h-3.5 w-3.5" />
                    </IconButton>
                    <IconButton
                      label={`Delete ${task.name}`}
                      variant="ghost"
                      size="sm"
                      className="hover:text-iris-danger"
                      onClick={() => onDelete(task)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconButton>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Small helper so pages can show a resolve hint consistently. */
export function TaskResolveHint() {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-iris-text-muted">
      <Check className="h-3 w-3" />
      Check to resolve
    </span>
  );
}
