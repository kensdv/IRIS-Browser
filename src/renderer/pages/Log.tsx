import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  Filter,
  RefreshCw,
  ScrollText,
  Search,
  Trash2,
  X
} from "lucide-react";
import { Badge, Button, EmptyState, IconButton, PageHeader, Select } from "../components/ui";
import { cn } from "../lib/utils";
import type { ActionLog, Profile } from "../../shared/ipc";

type DateRange = "today" | "7d" | "30d" | "all";

const DATE_RANGE_OPTIONS: { value: DateRange; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "7d", label: "Last 7 days" },
  { value: "30d", label: "Last 30 days" },
  { value: "all", label: "All time" }
];

const ENTITY_OPTIONS = [
  { value: "", label: "All entities" },
  { value: "profiles", label: "Profiles" },
  { value: "proxy", label: "Proxy" },
  { value: "tags", label: "Tags" },
  { value: "folders", label: "Folders" },
  { value: "extensions", label: "Extensions" },
  { value: "templates", label: "Templates" },
  { value: "api", label: "API" }
];

type ActionTone = "success" | "warn" | "danger" | "info" | "gold" | "default";

function actionTone(action: string): ActionTone {
  const a = action.toLowerCase();
  if (a.includes("delete") || a.includes("purge") || a.includes("error") || a.includes("fail")) return "danger";
  if (a.includes("create") || a.includes("add") || a.includes("import") || a.includes("restore") || a.includes("clone")) {
    return "success";
  }
  if (a.includes("launch") || a.includes("start")) return "info";
  if (a.includes("stop") || a.includes("update") || a.includes("move") || a.includes("edit")) return "warn";
  if (a.includes("export")) return "gold";
  return "default";
}

const toneDot: Record<ActionTone, string> = {
  success: "bg-iris-success",
  warn: "bg-iris-warn",
  danger: "bg-iris-danger",
  info: "bg-iris-info",
  gold: "bg-iris-gold",
  default: "bg-iris-text-muted"
};

const toneBadge: Record<ActionTone, "success" | "warn" | "danger" | "default" | "gold" | "outline"> = {
  success: "success",
  warn: "warn",
  danger: "danger",
  info: "default",
  gold: "gold",
  default: "outline"
};

function prettyAction(action: string): string {
  return action
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function startOfToday(): number {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

function rangeStart(range: DateRange): number | null {
  const now = Date.now();
  switch (range) {
    case "today":
      return startOfToday();
    case "7d":
      return now - 7 * 24 * 60 * 60 * 1000;
    case "30d":
      return now - 30 * 24 * 60 * 60 * 1000;
    default:
      return null;
  }
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
}

interface Filters {
  range: DateRange;
  user: string;
  entity: string;
  action: string;
}

const DEFAULT_FILTERS: Filters = { range: "30d", user: "", entity: "", action: "" };

export function Log() {
  const [logs, setLogs] = useState<ActionLog[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Filters>(DEFAULT_FILTERS);
  const [applied, setApplied] = useState<Filters>(DEFAULT_FILTERS);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [logsData, profilesData] = await Promise.all([
        window.iris.log.list(5000),
        window.iris.profiles.list()
      ]);
      setLogs(logsData);
      setProfiles(profilesData);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const profileNames = useMemo(() => new Map(profiles.map((profile) => [profile.id, profile.name])), [profiles]);

  const users = useMemo(() => {
    const set = new Set<string>();
    logs.forEach((log) => {
      if (log.user) set.add(log.user);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const start = rangeStart(applied.range);
    const actionQuery = applied.action.trim().toLowerCase();
    return logs.filter((log) => {
      if (start !== null && log.ts < start) return false;
      if (applied.user && (log.user || "") !== applied.user) return false;
      if (applied.entity && (log.entity || "") !== applied.entity) return false;
      if (actionQuery) {
        const haystack = `${log.action} ${log.detail || ""}`.toLowerCase();
        if (!haystack.includes(actionQuery)) return false;
      }
      return true;
    });
  }, [logs, applied]);

  const isFiltered =
    applied.range !== DEFAULT_FILTERS.range ||
    applied.user !== "" ||
    applied.entity !== "" ||
    applied.action !== "";

  const applyFilters = () => setApplied({ ...draft, action: draft.action.trim() });

  const clearFilters = () => {
    setDraft(DEFAULT_FILTERS);
    setApplied(DEFAULT_FILTERS);
  };

  const handleExportCSV = async () => {
    const csv = await window.iris.log.exportCSV();
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `iris-action-log-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleClear = async () => {
    if (!confirm("Clear the entire action log? This cannot be undone.")) return;
    await window.iris.log.clear();
    await loadData();
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-iris-border bg-iris-bg-base/50 px-5 pb-3 pt-4">
        <PageHeader
          eyebrow="Activity"
          title="Action Log"
          subtitle={
            <>
              Last 30 days of activity
              <span className="ml-1 text-iris-text-muted">
                · {filteredLogs.length} of {logs.length} events
              </span>
            </>
          }
          actions={
            <>
              <IconButton label="Refresh" variant="outline" onClick={loadData} disabled={loading}>
                <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
              </IconButton>
              <Button variant="secondary" onClick={handleExportCSV} disabled={logs.length === 0}>
                <Download className="h-4 w-4" />
                Export CSV
              </Button>
              <Button variant="ghost" onClick={handleClear} disabled={logs.length === 0}>
                <Trash2 className="h-4 w-4" />
                Clear log
              </Button>
            </>
          }
        />

        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-iris-text-muted">Range</span>
            <Select
              value={draft.range}
              onChange={(e) => setDraft({ ...draft, range: e.target.value as DateRange })}
              options={DATE_RANGE_OPTIONS}
              className="h-8 w-36"
              aria-label="Date range"
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-iris-text-muted">User</span>
            <Select
              value={draft.user}
              onChange={(e) => setDraft({ ...draft, user: e.target.value })}
              options={[{ value: "", label: "All users" }, ...users.map((user) => ({ value: user, label: user }))]}
              className="h-8 w-40"
              aria-label="Filter by user"
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-iris-text-muted">Entity</span>
            <Select
              value={draft.entity}
              onChange={(e) => setDraft({ ...draft, entity: e.target.value })}
              options={ENTITY_OPTIONS}
              className="h-8 w-40"
              aria-label="Filter by entity"
            />
          </div>
          <div className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-iris-text-muted">Action</span>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-iris-text-muted" />
              <input
                value={draft.action}
                onChange={(e) => setDraft({ ...draft, action: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") applyFilters();
                }}
                placeholder="Search action or details..."
                aria-label="Search actions"
                className="h-8 w-64 rounded-md border border-iris-border bg-iris-bg-inset pl-8 pr-3 text-sm text-iris-text transition-colors placeholder:text-iris-text-muted hover:border-iris-border-light focus-visible:border-iris-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold/40"
              />
            </div>
          </div>
          <div className="flex items-center gap-2 pb-px">
            <Button size="sm" onClick={applyFilters} className="h-8">
              <Filter className="h-3.5 w-3.5" />
              Apply
            </Button>
            <Button size="sm" variant="ghost" onClick={clearFilters} className="h-8" disabled={!isFiltered && !draft.action}>
              <X className="h-3.5 w-3.5" />
              Clear
            </Button>
          </div>
        </div>
      </div>

      <div className="iris-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {logs.length === 0 ? (
          <EmptyState
            title="No log entries yet"
            description="Profile launches, edits, imports and deletions are recorded here automatically."
            icon={<ScrollText className="h-8 w-8 text-iris-gold" />}
          />
        ) : filteredLogs.length === 0 ? (
          <EmptyState
            title="No matching events"
            description="Try widening the date range or clearing the filters."
            icon={<ScrollText className="h-8 w-8 text-iris-gold" />}
            action={
              <Button variant="secondary" onClick={clearFilters}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <div className="overflow-hidden rounded-lg border border-iris-border bg-iris-bg-raised">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-iris-border bg-iris-bg-inset">
                    {["Time", "User", "Entity", "Action", "Details", "Profile"].map((label) => (
                      <th
                        key={label}
                        className="h-9 whitespace-nowrap px-3 text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-muted"
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.map((log) => {
                    const tone = actionTone(log.action);
                    return (
                      <tr
                        key={log.id}
                        className="h-10 border-b border-iris-border transition-colors last:border-0 hover:bg-iris-bg-hover"
                      >
                        <td className="whitespace-nowrap px-3 font-mono text-[11px] text-iris-text-dim">
                          {formatTime(log.ts)}
                        </td>
                        <td className="whitespace-nowrap px-3 text-xs text-iris-text-dim">{log.user || "—"}</td>
                        <td className="whitespace-nowrap px-3">
                          {log.entity ? (
                            <Badge variant="outline">{log.entity}</Badge>
                          ) : (
                            <span className="text-xs text-iris-text-muted">—</span>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-3">
                          <span className="inline-flex items-center gap-1.5">
                            <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", toneDot[tone])} />
                            <Badge variant={toneBadge[tone]}>{prettyAction(log.action)}</Badge>
                          </span>
                        </td>
                        <td className="max-w-[420px] truncate px-3 text-xs text-iris-text-dim" title={log.detail || undefined}>
                          {log.detail || <span className="text-iris-text-muted">—</span>}
                        </td>
                        <td className="whitespace-nowrap px-3 text-xs text-iris-text-dim">
                          {log.profile_id ? (
                            profileNames.get(log.profile_id) || "Unknown profile"
                          ) : (
                            <span className="text-iris-text-muted">System</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="flex items-center justify-between border-t border-iris-border bg-iris-bg-inset/60 px-3 py-2 text-[11px] text-iris-text-dim">
              <span>
                Showing {filteredLogs.length} event{filteredLogs.length === 1 ? "" : "s"}
                {isFiltered ? " (filtered)" : ""}
              </span>
              <span className="text-iris-text-muted">
                {applied.range === "all" ? "All time" : DATE_RANGE_OPTIONS.find((o) => o.value === applied.range)?.label}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
