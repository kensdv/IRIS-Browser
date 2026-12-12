import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Copy,
  Eye,
  EyeOff,
  Info,
  Pencil,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
  Zap
} from "lucide-react";
import { Checkbox, IconButton, StatusDot } from "../ui";
import { cn } from "../../lib/utils";
import type { Proxy } from "../../../shared/ipc";
import {
  countryFlag,
  countryLabel,
  proxyAddress,
  proxyProtocol,
  proxyStatusMeta,
  relativeTime
} from "./helpers";

interface ProxyTableProps {
  proxies: Proxy[];
  usage: Record<string, number>;
  selected: Set<string>;
  allSelected: boolean;
  checking: Set<string>;
  changing: Set<string>;
  onToggleAll: (checked: boolean) => void;
  onToggle: (id: string, checked: boolean) => void;
  onEdit: (proxy: Proxy) => void;
  onCopy: (proxy: Proxy) => void;
  onCheck: (id: string) => void;
  onChangeIp: (proxy: Proxy) => void;
  onDelete: (proxy: Proxy) => void;
}

function DetailItem({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <div className="min-w-0">
      <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-iris-text-muted">
        {label}
      </div>
      <div className="truncate text-[11px] text-iris-text-dim" title={value ? String(value) : undefined}>
        {value === undefined || value === null || value === "" ? "—" : value}
      </div>
    </div>
  );
}

function DetailsPopover({ proxy }: { proxy: Proxy }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const anchorRef = useRef<HTMLSpanElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const openPanel = () => {
    const rect = anchorRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 296;
    const height = 236;
    let left = rect.right - width;
    left = Math.max(8, Math.min(left, window.innerWidth - width - 8));
    let top = rect.bottom + 6;
    if (top + height > window.innerHeight) {
      top = Math.max(8, rect.top - height - 6);
    }
    setPosition({ top, left });
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    const close = () => setOpen(false);

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
    };
  }, [open]);

  return (
    <span ref={anchorRef} className="inline-flex">
      <IconButton
        label="Connection details"
        size="sm"
        active={open}
        onClick={() => (open ? setOpen(false) : openPanel())}
      >
        <Info className="h-3.5 w-3.5" />
      </IconButton>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            style={{ position: "fixed", top: position.top, left: position.left, width: 296 }}
            className="iris-animate-in z-[90] rounded-lg border border-iris-border bg-iris-bg-raised p-3 shadow-pop"
          >
            <div className="mb-2 flex items-center gap-2 border-b border-iris-border pb-2">
              <span className="text-base leading-none">{countryFlag(proxy.country_code)}</span>
              <span className="text-xs font-semibold text-iris-text">
                {countryLabel(proxy) || "Unknown location"}
              </span>
              {proxy.country && (
                <span className="truncate text-[11px] text-iris-text-muted">{proxy.country}</span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-2">
              <DetailItem label="IP" value={proxy.ip} />
              <DetailItem label="ISP" value={proxy.isp} />
              <DetailItem label="Connection" value={proxy.connection_type} />
              <DetailItem label="City" value={proxy.city} />
              <DetailItem label="Timezone" value={proxy.timezone} />
              <div className="min-w-0">
                <div className="text-[9px] font-semibold uppercase tracking-[0.12em] text-iris-text-muted">
                  UDP
                </div>
                <div className="flex items-center gap-1 text-[11px] text-iris-text-dim">
                  {proxy.udp ? (
                    <>
                      <Wifi className="h-3 w-3 text-iris-success" />
                      Supported
                    </>
                  ) : (
                    <>
                      <WifiOff className="h-3 w-3 text-iris-text-muted" />
                      Not detected
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="mt-2 border-t border-iris-border pt-2">
              <DetailItem label="Network fingerprint" value={proxy.network_fingerprint} />
            </div>
          </div>,
          document.body
        )}
    </span>
  );
}

export function ProxyTable({
  proxies,
  usage,
  selected,
  allSelected,
  checking,
  changing,
  onToggleAll,
  onToggle,
  onEdit,
  onCopy,
  onCheck,
  onChangeIp,
  onDelete
}: ProxyTableProps) {
  const [revealed, setRevealed] = useState<Set<string>>(new Set());

  const toggleReveal = (id: string) => {
    setRevealed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const headerClass =
    "h-9 whitespace-nowrap border-b border-iris-border bg-iris-bg-inset px-3 text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-iris-text-muted";

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1120px] border-collapse text-left">
        <thead>
          <tr>
            <th className={cn(headerClass, "w-9 pr-0")}>
              <Checkbox
                checked={allSelected}
                onChange={(event) => onToggleAll(event.target.checked)}
                aria-label="Select all proxies"
              />
            </th>
            <th className={headerClass}>Name</th>
            <th className={cn(headerClass, "w-[74px]")}>Profiles</th>
            <th className={cn(headerClass, "w-[92px]")}>Protocol</th>
            <th className={cn(headerClass, "w-[160px]")}>Address</th>
            <th className={cn(headerClass, "w-[120px]")}>Login</th>
            <th className={cn(headerClass, "w-[130px]")}>Password</th>
            <th className={cn(headerClass, "w-[88px]")}>Country</th>
            <th className={cn(headerClass, "w-[48px] text-center")}>Details</th>
            <th className={cn(headerClass, "w-[150px]")}>Status</th>
            <th className={cn(headerClass, "w-[168px]")}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {proxies.length === 0 ? (
            <tr>
              <td colSpan={11} className="h-24 text-center text-xs text-iris-text-muted">
                No proxies match the current filters.
              </td>
            </tr>
          ) : (
            proxies.map((proxy) => {
              const status = proxyStatusMeta(proxy);
              const isSelected = selected.has(proxy.id);
              const isRevealed = revealed.has(proxy.id);

              return (
                <tr
                  key={proxy.id}
                  className={cn(
                    "h-10 border-b border-iris-border/70 transition-colors hover:bg-iris-bg-hover",
                    isSelected && "bg-iris-accent-soft/60"
                  )}
                >
                  <td className="h-10 px-3 pr-0 align-middle">
                    <Checkbox
                      checked={isSelected}
                      onChange={(event) => onToggle(proxy.id, event.target.checked)}
                      aria-label={`Select ${proxy.label}`}
                    />
                  </td>

                  <td className="h-10 px-3 align-middle">
                    <button
                      type="button"
                      onClick={() => onEdit(proxy)}
                      className="flex max-w-[220px] items-center gap-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold"
                      title={proxy.label}
                    >
                      <span className="truncate text-[13px] font-medium text-iris-text hover:text-iris-accent-hi">
                        {proxy.label}
                      </span>
                      {proxy.kind === "vpn" && (
                        <span className="shrink-0 rounded border border-iris-accent/35 bg-iris-accent-soft px-1 py-px text-[9px] font-semibold uppercase tracking-wide text-iris-accent-hi">
                          VPN
                        </span>
                      )}
                    </button>
                  </td>

                  <td className="h-10 px-3 align-middle">
                    <span className="inline-flex h-5 min-w-5 items-center justify-center rounded bg-iris-bg-inset px-1.5 text-[11px] font-medium text-iris-text-dim">
                      {usage[proxy.id] ?? 0}
                    </span>
                  </td>

                  <td className="h-10 px-3 align-middle">
                    <span className="inline-flex rounded border border-iris-border bg-iris-bg-inset px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-iris-text-dim">
                      {proxyProtocol(proxy)}
                    </span>
                  </td>

                  <td className="h-10 px-3 align-middle">
                    <span className="whitespace-nowrap font-mono text-[11px] text-iris-text-dim">
                      {proxyAddress(proxy)}
                    </span>
                  </td>

                  <td className="h-10 px-3 align-middle">
                    <span className="block max-w-[120px] truncate text-xs text-iris-text-dim">
                      {proxy.username || "—"}
                    </span>
                  </td>

                  <td className="h-10 px-3 align-middle">
                    {proxy.password ? (
                      <div className="flex items-center gap-1">
                        <span className="max-w-[86px] truncate font-mono text-[11px] text-iris-text-dim">
                          {isRevealed ? proxy.password : "••••••"}
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleReveal(proxy.id)}
                          aria-label={isRevealed ? "Hide password" : "Show password"}
                          className="rounded p-0.5 text-iris-text-muted transition-colors hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold"
                        >
                          {isRevealed ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-iris-text-muted">—</span>
                    )}
                  </td>

                  <td className="h-10 px-3 align-middle">
                    <span className="inline-flex items-center gap-1.5" title={proxy.country || undefined}>
                      <span className="text-sm leading-none">{countryFlag(proxy.country_code)}</span>
                      <span className="text-[11px] font-medium text-iris-text-dim">
                        {countryLabel(proxy) || "—"}
                      </span>
                    </span>
                  </td>

                  <td className="h-10 px-3 text-center align-middle">
                    <DetailsPopover proxy={proxy} />
                  </td>

                  <td className="h-10 px-3 align-middle">
                    <div
                      className="flex items-center gap-1.5"
                      title={`Last checked ${relativeTime(proxy.last_checked_at)}`}
                    >
                      <StatusDot tone={status.tone} />
                      <span
                        className={cn(
                          "text-[11px] font-medium",
                          status.tone === "success"
                            ? "text-iris-success"
                            : status.tone === "danger"
                              ? "text-iris-danger"
                              : "text-iris-text-muted"
                        )}
                      >
                        {status.label}
                      </span>
                      <span className="text-[10px] text-iris-text-muted">
                        {relativeTime(proxy.last_checked_at)}
                      </span>
                    </div>
                  </td>

                  <td className="h-10 px-3 align-middle">
                    <div className="flex items-center gap-0.5">
                      <IconButton label="Edit" size="sm" onClick={() => onEdit(proxy)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </IconButton>
                      <IconButton label="Copy proxy" size="sm" onClick={() => onCopy(proxy)}>
                        <Copy className="h-3.5 w-3.5" />
                      </IconButton>
                      {proxy.ip_change_url && (
                        <IconButton
                          label="Change IP"
                          size="sm"
                          onClick={() => onChangeIp(proxy)}
                          disabled={changing.has(proxy.id)}
                        >
                          <Zap className={cn("h-3.5 w-3.5", changing.has(proxy.id) && "animate-pulse")} />
                        </IconButton>
                      )}
                      <IconButton
                        label="Check proxy"
                        size="sm"
                        onClick={() => onCheck(proxy.id)}
                        disabled={checking.has(proxy.id)}
                      >
                        <RefreshCw className={cn("h-3.5 w-3.5", checking.has(proxy.id) && "animate-spin")} />
                      </IconButton>
                      <IconButton
                        label="Delete proxy"
                        size="sm"
                        variant="danger"
                        onClick={() => onDelete(proxy)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </IconButton>
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
