import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArchiveRestore,
  ChevronLeft,
  ChevronRight,
  Clock,
  Search,
  ShieldAlert,
  Trash2
} from "lucide-react";
import { Badge, Button, EmptyState, IconButton, PageHeader, Select, Tooltip } from "../components/ui";
import { cn } from "../lib/utils";
import type { Profile, Proxy, RunningInstance } from "../../shared/ipc";

const RETENTION_MS = 72 * 60 * 60 * 1000;
const FREE_RESTORE_MS = 7 * 24 * 60 * 60 * 1000;
const LOW_TIME_MS = 12 * 60 * 60 * 1000;

type PageSize = 10 | 25 | 50;

function deletionTs(profile: Profile): number {
  return profile.deleted_at || profile.updated_at || profile.created_at;
}

function formatDeletedAt(ts: number): string {
  return new Date(ts).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function formatTimeLeft(baseTs: number): { label: string; low: boolean; expired: boolean } {
  const remaining = baseTs + RETENTION_MS - Date.now();
  if (remaining <= 0) return { label: "Expired", low: true, expired: true };
  const hours = Math.floor(remaining / (60 * 60 * 1000));
  const minutes = Math.floor((remaining % (60 * 60 * 1000)) / (60 * 1000));
  return { label: `${hours}h ${minutes}m`, low: remaining < LOW_TIME_MS, expired: false };
}

export function Trash() {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [proxies, setProxies] = useState<Proxy[]>([]);
  const [running, setRunning] = useState<Set<string>>(new Set());
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [pageSize, setPageSize] = useState<PageSize>(25);
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);

  const loadTrash = useCallback(async () => {
    const [archived, proxyList, instances] = await Promise.all([
      window.iris.profiles.list(true),
      window.iris.proxies.list(),
      window.iris.browser.getAllInstances()
    ]);
    setProfiles(archived);
    setProxies(proxyList);
    setRunning(new Set(instances.map((instance: RunningInstance) => instance.profileId)));
    window.dispatchEvent(new CustomEvent("iris:data-changed"));
  }, []);

  useEffect(() => {
    loadTrash();
  }, [loadTrash]);

  useEffect(() => {
    const unsubscribe = window.iris.browser.onStatus((event) => {
      setRunning((prev) => {
        const next = new Set(prev);
        if (event.status === "stopped" || event.status === "crashed") next.delete(event.profileId);
        else next.add(event.profileId);
        return next;
      });
    });
    return unsubscribe;
  }, []);

  const proxyNames = useMemo(() => new Map(proxies.map((proxy) => [proxy.id, proxy.label])), [proxies]);

  const filtered = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const list = query
      ? profiles.filter((profile) => profile.name.toLowerCase().startsWith(query))
      : profiles;
    return [...list].sort((a, b) => deletionTs(b) - deletionTs(a));
  }, [profiles, searchQuery]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageStart = safePage * pageSize;
  const pageItems = filtered.slice(pageStart, pageStart + pageSize);

  useEffect(() => {
    setPage(0);
  }, [searchQuery, pageSize]);

  // Drop selections that are no longer visible in the filtered set.
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const visible = new Set(filtered.map((profile) => profile.id));
      let changed = false;
      const next = new Set<string>();
      prev.forEach((id) => {
        if (visible.has(id)) next.add(id);
        else changed = true;
      });
      return changed ? next : prev;
    });
  }, [filtered]);

  const allVisibleSelected = filtered.length > 0 && filtered.every((profile) => selectedIds.has(profile.id));

  const toggleSelectAll = (checked: boolean) => {
    setSelectedIds(checked ? new Set(filtered.map((profile) => profile.id)) : new Set());
  };

  const toggleSelect = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleRestore = async (id: string) => {
    setBusy(true);
    try {
      await window.iris.profiles.restore(id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      await loadTrash();
    } finally {
      setBusy(false);
    }
  };

  const handlePurge = async (id: string) => {
    if (running.has(id)) return;
    if (!confirm("Permanently delete this profile? This cannot be undone.")) return;
    setBusy(true);
    try {
      await window.iris.profiles.purge(id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      await loadTrash();
    } finally {
      setBusy(false);
    }
  };

  const handleBulkRestore = async () => {
    if (selectedIds.size === 0) return;
    setBusy(true);
    try {
      for (const id of Array.from(selectedIds)) await window.iris.profiles.restore(id);
      setSelectedIds(new Set());
      await loadTrash();
    } finally {
      setBusy(false);
    }
  };

  const handleBulkPurge = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    if (!confirm(`Permanently delete ${ids.length} profile(s)? This cannot be undone.`)) return;
    setBusy(true);
    try {
      await window.iris.profiles.batchPurge(ids);
      setSelectedIds(new Set());
      await loadTrash();
    } finally {
      setBusy(false);
    }
  };

  const clearSelection = () => setSelectedIds(new Set());

  const selectedCount = selectedIds.size;
  const selectedRunningCount = Array.from(selectedIds).filter((id) => running.has(id)).length;
  const showFrom = filtered.length === 0 ? 0 : pageStart + 1;
  const showTo = Math.min(pageStart + pageSize, filtered.length);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="shrink-0 border-b border-iris-border bg-iris-bg-base/50 px-5 pb-3 pt-4">
        <PageHeader
          eyebrow="Recovery"
          title="Trash bin"
          subtitle={
            <>
              Deleted profiles are kept for 72 hours, then deleted automatically.
              {profiles.length > 0 && (
                <span className="ml-1 text-iris-text-muted">
                  · {profiles.length} profile{profiles.length === 1 ? "" : "s"} in trash
                </span>
              )}
            </>
          }
          actions={
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-iris-text-muted" />
              <input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name..."
                aria-label="Search trash by name"
                className="h-8 w-56 rounded-md border border-iris-border bg-iris-bg-inset pl-8 pr-3 text-sm text-iris-text transition-colors placeholder:text-iris-text-muted hover:border-iris-border-light focus-visible:border-iris-gold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold/40"
              />
            </div>
          }
        />
      </div>

      <div className="iris-scroll min-h-0 flex-1 overflow-y-auto px-5 pb-24 pt-5">
        {profiles.length === 0 ? (
          <EmptyState
            title="Trash is empty"
            description="Profiles you delete are kept here for 72 hours before being permanently removed."
            icon={<Trash2 className="h-8 w-8 text-iris-gold" />}
            bullets={[
              { icon: <ArchiveRestore className="h-3.5 w-3.5" />, text: "Restore anytime within 72 hours" },
              { icon: <Clock className="h-3.5 w-3.5" />, text: "Auto-purged after 72 hours" },
              { icon: <ShieldAlert className="h-3.5 w-3.5" />, text: "Free restore within 7 days" }
            ]}
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No matching profiles"
            description={`Nothing in trash starts with "${searchQuery.trim()}".`}
            icon={<Search className="h-8 w-8 text-iris-gold" />}
            action={
              <Button variant="secondary" onClick={() => setSearchQuery("")}>
                Clear search
              </Button>
            }
          />
        ) : (
          <div className="overflow-hidden rounded-lg border border-iris-border bg-iris-bg-raised">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-iris-border bg-iris-bg-inset">
                    <th className="h-9 w-10 px-3">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={(e) => toggleSelectAll(e.target.checked)}
                        aria-label="Select all profiles in trash"
                      />
                    </th>
                    <th className="h-9 px-3 text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-muted">
                      Name
                    </th>
                    <th className="h-9 px-3 text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-muted">
                      Deleted at
                    </th>
                    <th className="h-9 px-3 text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-muted">
                      Deleted by
                    </th>
                    <th className="h-9 px-3 text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-muted">
                      Proxy
                    </th>
                    <th className="h-9 px-3 text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-muted">
                      Time left
                    </th>
                    <th className="h-9 px-3 text-right text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-muted">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((profile) => {
                    const base = deletionTs(profile);
                    const timeLeft = formatTimeLeft(base);
                    const isRunning = running.has(profile.id);
                    const freeRestore = Boolean(profile.deleted_at) && Date.now() - profile.deleted_at! < FREE_RESTORE_MS;
                    return (
                      <tr
                        key={profile.id}
                        className="h-12 border-b border-iris-border transition-colors last:border-0 hover:bg-iris-bg-hover"
                      >
                        <td className="px-3">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(profile.id)}
                            onChange={(e) => toggleSelect(profile.id, e.target.checked)}
                            aria-label={`Select ${profile.name}`}
                          />
                        </td>
                        <td className="px-3">
                          <div className="flex items-center gap-2">
                            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-iris-border bg-iris-bg-inset text-iris-text-muted">
                              <Trash2 className="h-3.5 w-3.5" />
                            </span>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-[13px] font-medium text-iris-text">{profile.name}</span>
                                {isRunning && (
                                  <Badge variant="success" className="shrink-0">
                                    Running
                                  </Badge>
                                )}
                              </div>
                              {freeRestore && (
                                <div className="mt-0.5 text-[10px] font-medium text-iris-success">Free restore</div>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="whitespace-nowrap px-3 text-xs text-iris-text-dim">{formatDeletedAt(base)}</td>
                        <td className="whitespace-nowrap px-3 text-xs text-iris-text-dim">
                          {profile.deleted_by || "—"}
                        </td>
                        <td className="whitespace-nowrap px-3 text-xs text-iris-text-dim">
                          {profile.proxy_id ? proxyNames.get(profile.proxy_id) || "Unknown proxy" : "—"}
                        </td>
                        <td className="whitespace-nowrap px-3">
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 text-xs font-medium",
                              timeLeft.low ? "text-iris-danger" : "text-iris-text-dim"
                            )}
                          >
                            <Clock className="h-3 w-3" />
                            {timeLeft.label}
                          </span>
                        </td>
                        <td className="px-3">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => handleRestore(profile.id)}
                              disabled={busy}
                            >
                              <ArchiveRestore className="h-3.5 w-3.5" />
                              Restore
                            </Button>
                            {isRunning ? (
                              <Tooltip content="Stop the profile before deleting it permanently" position="top">
                                <span className="inline-flex">
                                  <IconButton
                                    label="Delete permanently (stop the profile first)"
                                    size="sm"
                                    variant="danger"
                                    disabled
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </IconButton>
                                </span>
                              </Tooltip>
                            ) : (
                              <IconButton
                                label="Delete permanently"
                                size="sm"
                                variant="danger"
                                onClick={() => handlePurge(profile.id)}
                                disabled={busy}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </IconButton>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-iris-border bg-iris-bg-inset/60 px-3 py-2">
              <label className="inline-flex items-center gap-2 text-[11px] text-iris-text-dim">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={(e) => toggleSelectAll(e.target.checked)}
                  aria-label="Select all profiles in trash"
                />
                Select all
              </label>
              <div className="flex items-center gap-3 text-[11px] text-iris-text-dim">
                <span>
                  {showFrom}–{showTo} of {filtered.length}
                </span>
                <div className="w-24">
                  <Select
                    value={String(pageSize)}
                    onChange={(e) => setPageSize(Number(e.target.value) as PageSize)}
                    aria-label="Rows per page"
                    options={[
                      { value: "10", label: "10 / page" },
                      { value: "25", label: "25 / page" },
                      { value: "50", label: "50 / page" }
                    ]}
                    className="h-7 text-xs"
                  />
                </div>
                <div className="flex items-center gap-1">
                  <IconButton
                    label="Previous page"
                    size="sm"
                    variant="outline"
                    onClick={() => setPage((p) => Math.max(0, p - 1))}
                    disabled={safePage <= 0}
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </IconButton>
                  <span className="px-1 tabular-nums">
                    {safePage + 1} / {pageCount}
                  </span>
                  <IconButton
                    label="Next page"
                    size="sm"
                    variant="outline"
                    onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                    disabled={safePage >= pageCount - 1}
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </IconButton>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {selectedCount > 0 && (
        <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex justify-center px-5 pb-5">
          <div className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-lg border border-iris-border bg-iris-bg-raised px-3 py-2 shadow-pop">
            <span className="text-xs text-iris-text-dim">
              <span className="font-semibold text-iris-text">{selectedCount}</span> selected
            </span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" onClick={handleBulkRestore} disabled={busy}>
                <ArchiveRestore className="h-3.5 w-3.5" />
                Restore ({selectedCount})
              </Button>
              {selectedRunningCount > 0 ? (
                <Tooltip
                  content={`${selectedRunningCount} selected profile${selectedRunningCount === 1 ? " is" : "s are"} running — stop them first`}
                  position="top"
                >
                  <span className="inline-flex">
                    <Button variant="danger" size="sm" disabled>
                      <Trash2 className="h-3.5 w-3.5" />
                      Permanently delete ({selectedCount})
                    </Button>
                  </span>
                </Tooltip>
              ) : (
                <Button variant="danger" size="sm" onClick={handleBulkPurge} disabled={busy}>
                  <Trash2 className="h-3.5 w-3.5" />
                  Permanently delete ({selectedCount})
                </Button>
              )}
              <Button variant="ghost" size="sm" onClick={clearSelection}>
                Clear
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
