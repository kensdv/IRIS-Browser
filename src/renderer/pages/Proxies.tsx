import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowUpDown,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Upload,
  X
} from "lucide-react";
import { Button, Checkbox, EmptyState, IconButton, PageHeader } from "../components/ui";
import { useToast } from "../components/ToastHost";
import { cn } from "../lib/utils";
import type { Proxy } from "../../shared/ipc";
import { BulkAddModal } from "../components/proxies/BulkAddModal";
import { ProxyFormModal } from "../components/proxies/ProxyFormModal";
import { ProxyTable } from "../components/proxies/ProxyTable";
import {
  copyText,
  formatProxyUrl,
  MAX_PROXIES,
  mergeCheckResult,
  proxyStatusCategory,
  sortProxies,
  type ProxySortKey,
  type ProxyStatusFilter
} from "../components/proxies/helpers";

interface CheckProgress {
  done: number;
  total: number;
}

export function Proxies() {
  const { showToast } = useToast();

  const [proxies, setProxies] = useState<Proxy[]>([]);
  const [usage, setUsage] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ProxyStatusFilter>("all");
  const [sortKey, setSortKey] = useState<ProxySortKey>("name");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [checking, setChecking] = useState<Set<string>>(new Set());
  const [changing, setChanging] = useState<Set<string>>(new Set());
  const [progress, setProgress] = useState<CheckProgress | null>(null);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Proxy | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [proxyData, profileData] = await Promise.all([
        window.iris.proxies.list(),
        window.iris.profiles.list()
      ]);
      setProxies(proxyData);

      const counts: Record<string, number> = {};
      for (const profile of profileData) {
        if (profile.proxy_id) counts[profile.proxy_id] = (counts[profile.proxy_id] || 0) + 1;
      }
      setUsage(counts);

      const validIds = new Set(proxyData.map((proxy) => proxy.id));
      setSelected((current) => new Set([...current].filter((id) => validIds.has(id))));
    } catch (error) {
      showToast("error", `Could not load proxies: ${(error as Error).message}`);
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(
    () => ({
      working: proxies.filter((proxy) => proxy.last_status === "working").length,
      failing: proxies.filter((proxy) => proxy.last_status === "not_working").length,
      unchecked: proxies.filter((proxy) => proxy.last_status === "unknown").length
    }),
    [proxies]
  );

  const filtered = useMemo(() => {
    let list = proxies;
    const query = search.trim().toLowerCase();
    if (query) list = list.filter((proxy) => proxy.label.toLowerCase().includes(query));
    if (statusFilter !== "all") {
      list = list.filter((proxy) => proxyStatusCategory(proxy) === statusFilter);
    }
    return sortProxies(list, sortKey, sortDir);
  }, [proxies, search, statusFilter, sortKey, sortDir]);

  const allSelected = filtered.length > 0 && filtered.every((proxy) => selected.has(proxy.id));

  const handleToggleAll = (checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      for (const proxy of filtered) {
        if (checked) next.add(proxy.id);
        else next.delete(proxy.id);
      }
      return next;
    });
  };

  const handleToggle = (id: string, checked: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const checkIds = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;

      setChecking((current) => {
        const next = new Set(current);
        for (const id of ids) next.add(id);
        return next;
      });
      setProgress({ done: 0, total: ids.length });

      let done = 0;
      for (const id of ids) {
        try {
          const result = await window.iris.proxies.check(id);
          setProxies((current) =>
            current.map((proxy) => (proxy.id === id ? mergeCheckResult(proxy, result) : proxy))
          );
        } catch {
          setProxies((current) =>
            current.map((proxy) =>
              proxy.id === id
                ? { ...proxy, last_status: "not_working", last_checked_at: Date.now() }
                : proxy
            )
          );
        } finally {
          done += 1;
          setProgress({ done, total: ids.length });
          setChecking((current) => {
            const next = new Set(current);
            next.delete(id);
            return next;
          });
        }
      }

      setProgress(null);
      await load();
    },
    [load]
  );

  const handleCheckAll = () => {
    void checkIds(proxies.map((proxy) => proxy.id));
  };

  const handleCheckSelected = () => {
    void checkIds([...selected]);
  };

  const handleCheckOne = (id: string) => {
    void checkIds([id]);
  };

  const handleCopy = async (proxy: Proxy) => {
    const text =
      proxy.kind === "vpn"
        ? proxy.vpn_config || `${proxy.vpn_protocol || "vpn"}://${proxy.label}`
        : formatProxyUrl(proxy);
    const copied = await copyText(text);
    showToast(copied ? "success" : "error", copied ? "Copied to clipboard" : "Could not copy");
  };

  const handleChangeIp = async (proxy: Proxy) => {
    if (!proxy.ip_change_url) return;
    setChanging((current) => new Set(current).add(proxy.id));
    try {
      try {
        await fetch(proxy.ip_change_url, { mode: "no-cors" });
      } catch {
        window.open(proxy.ip_change_url, "_blank");
      }
      await checkIds([proxy.id]);
      showToast("success", "IP change requested");
    } catch (error) {
      showToast("error", `IP change failed: ${(error as Error).message}`);
    } finally {
      setChanging((current) => {
        const next = new Set(current);
        next.delete(proxy.id);
        return next;
      });
    }
  };

  const handleDelete = async (proxy: Proxy) => {
    if (!confirm(`Delete "${proxy.label}"?`)) return;
    await window.iris.proxies.delete(proxy.id);
    setSelected((current) => {
      const next = new Set(current);
      next.delete(proxy.id);
      return next;
    });
    window.dispatchEvent(new CustomEvent("iris:data-changed"));
    await load();
    showToast("success", "Proxy deleted");
  };

  const handleDeleteSelected = async () => {
    if (selected.size === 0) return;
    if (!confirm(`Delete ${selected.size} selected connection${selected.size === 1 ? "" : "s"}?`)) return;
    for (const id of selected) await window.iris.proxies.delete(id);
    setSelected(new Set());
    window.dispatchEvent(new CustomEvent("iris:data-changed"));
    await load();
    showToast("success", "Selected proxies deleted");
  };

  const handleDataChanged = async () => {
    window.dispatchEvent(new CustomEvent("iris:data-changed"));
    await load();
  };

  const openCreate = () => {
    if (proxies.length >= MAX_PROXIES) {
      showToast("warning", `The manager already holds ${MAX_PROXIES} connections`);
      return;
    }
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (proxy: Proxy) => {
    setEditing(proxy);
    setFormOpen(true);
  };

  return (
    <div className="iris-scroll h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[1500px] px-5 pb-10 pt-4">
        <PageHeader
          eyebrow="Network"
          title={`${proxies.length}/${MAX_PROXIES} proxies & VPNs`}
          subtitle="Route every profile through its own proxy or VPN."
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-iris-text-muted" />
                <input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by name"
                  aria-label="Search proxies by name"
                  className="h-8 w-56 rounded-md border border-iris-border bg-iris-bg-inset pl-8 pr-7 text-sm text-iris-text transition-colors placeholder:text-iris-text-muted hover:border-iris-border-light focus:border-iris-gold focus:outline-none focus:ring-2 focus:ring-iris-gold/40"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="absolute right-1.5 top-1/2 grid h-5 w-5 -translate-y-1/2 place-items-center rounded text-iris-text-muted transition-colors hover:bg-iris-bg-hover hover:text-iris-text"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <IconButton label="Refresh proxies" onClick={() => void load()} disabled={loading}>
                <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
              </IconButton>
              <Button variant="secondary" onClick={() => setBulkOpen(true)}>
                <Upload className="h-4 w-4" />
                Bulk Add
              </Button>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Add proxy
              </Button>
            </div>
          }
        />

        {loading && proxies.length === 0 ? (
          <div className="mt-5 grid h-40 place-items-center rounded-lg border border-iris-border bg-iris-bg-raised text-sm text-iris-text-muted">
            Loading proxies...
          </div>
        ) : proxies.length === 0 ? (
          <div className="mt-5">
            <EmptyState
              title="No proxies or VPNs yet"
              description="Add HTTP, HTTPS, SOCKS or SSH proxies, or import WireGuard, AmneziaWG, OpenVPN and VLESS configs."
              icon={<Shield className="h-8 w-8 text-iris-accent" />}
              action={
                <>
                  <Button onClick={openCreate}>
                    <Plus className="h-4 w-4" />
                    Add proxy
                  </Button>
                  <Button variant="secondary" onClick={() => setBulkOpen(true)}>
                    <Upload className="h-4 w-4" />
                    Bulk Add
                  </Button>
                </>
              }
              bullets={[
                { icon: <Shield className="h-3.5 w-3.5" />, text: "One connection per profile" },
                { icon: <RefreshCw className="h-3.5 w-3.5" />, text: "Geo, ISP and UDP checks" },
                { icon: <Upload className="h-3.5 w-3.5" />, text: "Bulk import in any common format" }
              ]}
            />
          </div>
        ) : (
          <div className="mt-5 overflow-hidden rounded-lg border border-iris-border bg-iris-bg-raised shadow-card">
            <div className="flex flex-wrap items-center gap-2 border-b border-iris-border px-3 py-2">
              <Checkbox
                checked={allSelected}
                onChange={(event) => handleToggleAll(event.target.checked)}
                aria-label="Select all visible proxies"
              />
              <span className="text-[11px] text-iris-text-muted">Select all</span>
              <span className="text-[11px] text-iris-text-dim">{filtered.length} shown</span>

              {selected.size > 0 && (
                <>
                  <span className="h-3.5 w-px bg-iris-border" />
                  <span className="text-[11px] font-medium text-iris-accent-hi">
                    {selected.size} selected
                  </span>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleCheckSelected}
                    disabled={Boolean(progress)}
                  >
                    <RefreshCw className={cn("h-3.5 w-3.5", progress && "animate-spin")} />
                    Check selected
                  </Button>
                  <Button variant="danger" size="sm" onClick={handleDeleteSelected}>
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                </>
              )}

              <div className="ml-auto flex flex-wrap items-center gap-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleCheckAll}
                  disabled={Boolean(progress) || proxies.length === 0}
                >
                  <RefreshCw className={cn("h-3.5 w-3.5", progress && "animate-spin")} />
                  {progress ? `Checking ${progress.done}/${progress.total}` : "Check All"}
                </Button>

                <select
                  value={statusFilter}
                  onChange={(event) => setStatusFilter(event.target.value as ProxyStatusFilter)}
                  aria-label="Filter by status"
                  className="h-7 cursor-pointer rounded-md border border-iris-border bg-iris-bg-inset px-2 text-xs text-iris-text transition-colors hover:border-iris-border-light focus:border-iris-gold focus:outline-none focus:ring-2 focus:ring-iris-gold/40"
                >
                  <option value="all">All statuses</option>
                  <option value="working">Working</option>
                  <option value="failing">Failing</option>
                  <option value="unchecked">Unchecked</option>
                </select>

                <select
                  value={sortKey}
                  onChange={(event) => setSortKey(event.target.value as ProxySortKey)}
                  aria-label="Sort proxies"
                  className="h-7 cursor-pointer rounded-md border border-iris-border bg-iris-bg-inset px-2 text-xs text-iris-text transition-colors hover:border-iris-border-light focus:border-iris-gold focus:outline-none focus:ring-2 focus:ring-iris-gold/40"
                >
                  <option value="name">Sort: Name</option>
                  <option value="country">Sort: Country</option>
                  <option value="status">Sort: Status</option>
                </select>

                <IconButton
                  label={sortDir === "asc" ? "Sort descending" : "Sort ascending"}
                  size="sm"
                  onClick={() => setSortDir((current) => (current === "asc" ? "desc" : "asc"))}
                >
                  <ArrowUpDown className="h-3.5 w-3.5" />
                </IconButton>
              </div>
            </div>

            {progress && (
              <div className="h-0.5 w-full bg-iris-bg-inset">
                <div
                  className="h-full bg-iris-accent transition-all"
                  style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }}
                />
              </div>
            )}

            <ProxyTable
              proxies={filtered}
              usage={usage}
              selected={selected}
              allSelected={allSelected}
              checking={checking}
              changing={changing}
              onToggleAll={handleToggleAll}
              onToggle={handleToggle}
              onEdit={openEdit}
              onCopy={(proxy) => void handleCopy(proxy)}
              onCheck={handleCheckOne}
              onChangeIp={(proxy) => void handleChangeIp(proxy)}
              onDelete={(proxy) => void handleDelete(proxy)}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-iris-border px-3 py-2 text-[11px] text-iris-text-muted">
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-iris-success" />
                  {counts.working} working
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-iris-danger" />
                  {counts.failing} failing
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-iris-text-muted" />
                  {counts.unchecked} unchecked
                </span>
              </div>
              <span>
                {proxies.length} total · {Math.max(0, MAX_PROXIES - proxies.length)} slots left
              </span>
            </div>
          </div>
        )}
      </div>

      <BulkAddModal
        open={bulkOpen}
        existingCount={proxies.length}
        onClose={() => setBulkOpen(false)}
        onSaved={handleDataChanged}
      />

      <ProxyFormModal
        open={formOpen}
        proxy={editing}
        onClose={() => setFormOpen(false)}
        onChanged={handleDataChanged}
      />
    </div>
  );
}
