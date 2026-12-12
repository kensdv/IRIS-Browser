import React, { useEffect, useState } from "react";
import { Clock, History, Loader2 } from "lucide-react";
import type { ActionLog } from "../../../shared/ipc";

interface ProfileHistoryProps {
  profileId?: string;
}

function formatTimestamp(ts: number): string {
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function relativeTime(ts: number): string {
  const seconds = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString();
}

const ACTION_LABELS: Record<string, string> = {
  profile_created: "Profile created",
  profile_updated: "Profile updated",
  profile_deleted: "Profile deleted",
  profile_launched: "Profile launched",
  profile_stopped: "Profile stopped",
  profile_moved: "Moved to folder",
  profile_exported: "Exported",
  profile_imported: "Imported",
  profile_imported_local: "Imported from local browser",
  profile_imported_remote: "Imported remote bundle",
  cookie_imported: "Cookies imported",
  proxy_created: "Proxy created"
};

export function ProfileHistory({ profileId }: ProfileHistoryProps) {
  const [logs, setLogs] = useState<ActionLog[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (!profileId) {
      setLogs([]);
      return;
    }
    setLoading(true);
    window.iris.log
      .listByProfile(profileId, 200)
      .then((rows) => {
        if (!cancelled) setLogs(rows);
      })
      .catch(() => {
        if (!cancelled) setLogs([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profileId]);

  if (!profileId) {
    return (
      <div className="rounded-lg border border-dashed border-iris-border px-4 py-12 text-center">
        <History className="mx-auto mb-2 h-9 w-9 text-iris-text-muted" />
        <p className="text-sm text-iris-text">No history yet</p>
        <p className="mt-1 text-xs text-iris-text-dim">History appears after the profile is saved.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 rounded-lg border border-iris-border px-4 py-12 text-xs text-iris-text-dim">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading history...
      </div>
    );
  }

  if (logs.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-iris-border px-4 py-12 text-center">
        <History className="mx-auto mb-2 h-9 w-9 text-iris-text-muted" />
        <p className="text-sm text-iris-text">No activity recorded</p>
        <p className="mt-1 text-xs text-iris-text-dim">Launch, edit or move this profile to build a timeline.</p>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      <div className="mb-2 flex items-center gap-2 text-xs text-iris-text-dim">
        <Clock className="h-3.5 w-3.5" />
        {logs.length} events
      </div>
      <ol className="relative space-y-0.5 border-l border-iris-border pl-4">
        {logs.map((log) => (
          <li key={log.id} className="relative py-1.5">
            <span className="absolute -left-[21px] top-2.5 h-2 w-2 rounded-full border border-iris-border bg-iris-gold" />
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-xs font-medium text-iris-text">
                {ACTION_LABELS[log.action] || log.action}
              </span>
              <span className="shrink-0 text-[10px] text-iris-text-muted" title={formatTimestamp(log.ts)}>
                {relativeTime(log.ts)}
              </span>
            </div>
            {log.detail && <p className="mt-0.5 text-[11px] text-iris-text-dim">{log.detail}</p>}
            <p className="mt-0.5 text-[10px] text-iris-text-muted">{formatTimestamp(log.ts)}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
