import React, { useMemo } from "react";
import {
  ArrowDown,
  ArrowUp,
  Cookie,
  Copy,
  Download,
  Edit,
  FileText,
  Folder as FolderIcon,
  History,
  ListChecks,
  MoreHorizontal,
  Play,
  Share2,
  Shield,
  Square,
  Tag as TagIcon,
  Trash2,
  Upload,
  Zap
} from "lucide-react";
import { Checkbox, CountryFlag, IconButton, Menu, MenuItem, MenuLabel, MenuSeparator, StatusDot } from "../ui";
import { ProfileIconValue } from "./SocialIcon";
import { cn } from "../../lib/utils";
import { PROFILE_NAME_MAX, PROFILE_NOTE_MAX } from "../../../shared/limits";
import type {
  Folder,
  Profile,
  Proxy,
  RunningInstance,
  Tag
} from "../../../shared/ipc";

/* -------------------------------------------------------------------------- */
/* Shared types + helpers                                                     */
/* -------------------------------------------------------------------------- */

export interface ProfileWithTags extends Profile {
  profileTags: Tag[];
}

export type TaskCounts = { upcoming: number; triggered: number; resolved: number };

export type ColumnKey =
  | "description"
  | "proxy"
  | "folder"
  | "work_time"
  | "size"
  | "tags"
  | "tasks"
  | "launches"
  | "created"
  | "cookies"
  | "id";

export const OPTIONAL_COLUMNS: { key: ColumnKey; label: string; default: boolean }[] = [
  { key: "description", label: "Description", default: true },
  { key: "proxy", label: "Proxy / VPN", default: true },
  { key: "folder", label: "Folder", default: false },
  { key: "work_time", label: "Work time", default: false },
  { key: "size", label: "Size", default: false },
  { key: "tags", label: "Tags", default: true },
  { key: "tasks", label: "Tasks", default: true },
  { key: "launches", label: "Launches", default: false },
  { key: "created", label: "Created", default: true },
  { key: "cookies", label: "Cookies", default: false },
  { key: "id", label: "ID", default: false }
];

export const DEFAULT_COLUMNS: ColumnKey[] = OPTIONAL_COLUMNS.filter((column) => column.default).map(
  (column) => column.key
);

export const COLUMN_LABEL: Record<ColumnKey, string> = OPTIONAL_COLUMNS.reduce(
  (acc, column) => ({ ...acc, [column.key]: column.label }),
  {} as Record<ColumnKey, string>
);

/** Country the profile is supposed to look like, from its stored expected geo. */
export function profileCountry(profile: Profile): { code?: string; name?: string } | null {
  if (!profile.expected_geo_json) return null;
  try {
    const geo = JSON.parse(profile.expected_geo_json) as { country?: string; countryCode?: string };
    if (geo.countryCode || geo.country) {
      return { code: geo.countryCode, name: geo.country };
    }
  } catch {
    // Ignore malformed legacy rows.
  }
  return null;
}

export function timeAgo(ts?: number): string {
  if (!ts) return "Never";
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

export function formatDuration(ms?: number): string {
  if (!ms || ms <= 0) return "—";
  const totalMinutes = Math.floor(ms / 60000);
  if (totalMinutes < 60) return `${totalMinutes}m`;
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours < 24) return minutes ? `${hours}h ${minutes}m` : `${hours}h`;
  const days = Math.floor(hours / 24);
  return `${days}d ${hours % 24}h`;
}

function formatDate(ts?: number): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function parseStorage(profile: Profile): { sizeKb?: number; cookies?: number } {
  if (!profile.storage_json) return {};
  try {
    const parsed = JSON.parse(profile.storage_json) as Record<string, unknown>;
    const size = parsed.sizeKb ?? parsed.size ?? parsed.size_kb;
    const cookies = parsed.cookies ?? parsed.cookieCount ?? parsed.cookie_count;
    return {
      sizeKb: typeof size === "number" ? size : undefined,
      cookies: typeof cookies === "number" ? cookies : undefined
    };
  } catch {
    return {};
  }
}

function parseFingerprint(profile: Profile) {
  if (!profile.fingerprint_json) return null;
  try {
    return JSON.parse(profile.fingerprint_json) as { platform?: string; userAgent?: string };
  } catch {
    return null;
  }
}

export function profileOs(profile: Profile): { label: string; emoji: string } {
  const fingerprint = parseFingerprint(profile);
  const raw = `${fingerprint?.platform || ""} ${profile.source_os || ""}`.toLowerCase();
  if (raw.includes("android")) return { label: "Android", emoji: "🤖" };
  if (raw.includes("mac") || raw.includes("darwin")) return { label: "macOS", emoji: "🍎" };
  if (raw.includes("linux")) return { label: "Linux", emoji: "🐧" };
  if (raw.includes("win")) return { label: "Windows", emoji: "🪟" };
  return { label: "Unknown", emoji: "🖥️" };
}

function profileStatus(profile: Profile, instance?: RunningInstance) {
  if (instance) {
    if (instance.status === "starting") return { label: "Starting", tone: "warn" as const, pulse: true };
    if (instance.status === "crashed") return { label: "Crashed", tone: "danger" as const, pulse: false };
    return { label: "Running", tone: "success" as const, pulse: true };
  }
  if (profile.status === "error") return { label: "Error", tone: "danger" as const, pulse: false };
  if (profile.status === "draft") return { label: "Draft", tone: "warn" as const, pulse: false };
  return { label: "Stopped", tone: "idle" as const, pulse: false };
}

/** Existing profiles may predate the cap; keep the table to one tidy line. */
function displayName(name: string): string {
  const chars = Array.from(name);
  if (chars.length <= PROFILE_NAME_MAX) return name;
  return `${chars.slice(0, PROFILE_NAME_MAX - 1).join("")}…`;
}

function displayNote(note: string | null | undefined): string | null {
  if (!note) return null;
  const chars = Array.from(note);
  if (chars.length <= PROFILE_NOTE_MAX) return note;
  return `${chars.slice(0, PROFILE_NOTE_MAX - 1).join("")}…`;
}

function orderedTags(profile: ProfileWithTags): Tag[] {
  if (!profile.pinned_tag_id) return profile.profileTags;
  return [...profile.profileTags].sort((a, b) => {
    if (a.id === profile.pinned_tag_id) return -1;
    if (b.id === profile.pinned_tag_id) return 1;
    return 0;
  });
}

function TagChip({ tag, muted }: { tag: Tag; muted?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-[120px] items-center gap-1 truncate rounded-full px-2 py-[2px] text-[10.5px] font-semibold leading-[15px]",
        muted && "opacity-90"
      )}
      style={{
        color: tag.color,
        backgroundColor: `${tag.color}1c`,
        border: `1px solid ${tag.color}30`
      }}
      title={tag.name}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: tag.color }} />
      <span className="truncate">{tag.name}</span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Table                                                                      */
/* -------------------------------------------------------------------------- */

interface ProfileTableProps {
  profiles: ProfileWithTags[];
  columns: ColumnKey[];
  selected: Set<string>;
  instances: Map<string, RunningInstance>;
  proxies: Proxy[];
  folders: Folder[];
  taskCounts: Record<string, TaskCounts>;
  sortKey: string;
  onSort: (key: string) => void;
  onToggle: (id: string, checked: boolean) => void;
  onToggleAll: (checked: boolean) => void;
  onOpen: (profile: Profile) => void;
  onQuickEdit: (profile: Profile) => void;
  onLaunch: (id: string) => void;
  onStop: (id: string) => void;
  onEdit: (profile: Profile) => void;
  onClone: (id: string) => void;
  onCookieRobot: (id: string) => void;
  onTasks: (id: string) => void;
  onExport: (id: string) => void;
  onImportCookies: (id: string) => void;
  onMove: (id: string, folderId: string | null) => void;
  onHistory: (id: string) => void;
  onDelete: (id: string) => void;
  onVerify: (id: string) => void;
  onShare: (profile: Profile) => void;
  onDragStart: (event: React.DragEvent, id: string) => void;
  onDragEnd: () => void;
}

const COL_WIDTH: Partial<Record<ColumnKey, string>> = {
  description: "w-[180px]",
  proxy: "w-[150px]",
  folder: "w-[130px]",
  work_time: "w-[96px]",
  size: "w-[84px]",
  tags: "w-[170px]",
  tasks: "w-[150px]",
  launches: "w-[84px]",
  created: "w-[116px]",
  cookies: "w-[84px]",
  id: "w-[104px]"
};

export function ProfileTable({
  profiles,
  columns,
  selected,
  instances,
  proxies,
  folders,
  taskCounts,
  sortKey,
  onSort,
  onToggle,
  onToggleAll,
  onOpen,
  onQuickEdit,
  onLaunch,
  onStop,
  onEdit,
  onClone,
  onCookieRobot,
  onTasks,
  onExport,
  onImportCookies,
  onMove,
  onHistory,
  onDelete,
  onVerify,
  onShare,
  onDragStart,
  onDragEnd
}: ProfileTableProps) {
  const proxyById = useMemo(() => new Map(proxies.map((proxy) => [proxy.id, proxy])), [proxies]);
  const folderById = useMemo(() => new Map(folders.map((folder) => [folder.id, folder])), [folders]);
  const allSelected = profiles.length > 0 && profiles.every((profile) => selected.has(profile.id));

  const sortable = (key: string) => (key === "name" || key === "created" ? "cursor-pointer select-none" : "");

  const headerCell = (label: string, key: string, width?: string) => (
    <th
      key={key}
      className={cn(
        "whitespace-nowrap px-2.5 text-left text-[10px] font-semibold uppercase tracking-[0.08em] text-iris-text-muted",
        width,
        sortable(key)
      )}
      onClick={key === "name" || key === "created" ? () => onSort(key) : undefined}
    >
      <span className="inline-flex items-center gap-1">
        {label}
        {sortKey === `${key}_asc` && <ArrowUp className="h-3 w-3" />}
        {sortKey === `${key}_desc` && <ArrowDown className="h-3 w-3" />}
      </span>
    </th>
  );

  return (
    <table className="w-full min-w-[960px] border-separate border-spacing-0 text-[12px]">
      <thead className="sticky top-0 z-10 bg-iris-bg-subtle/95 backdrop-blur-sm">
        <tr className="h-9 [&>th]:border-b [&>th]:border-iris-border">
          <th className="w-9 px-2.5 text-left">
            <Checkbox
              checked={allSelected}
              onChange={(event) => onToggleAll(event.target.checked)}
              aria-label="Select all profiles"
            />
          </th>
          {headerCell("Title", "name", "min-w-[240px]")}
          {columns.map((column) => headerCell(COLUMN_LABEL[column], column, COL_WIDTH[column]))}
          <th className="sticky right-0 z-20 w-[150px] bg-iris-bg-subtle px-2 text-right text-[10px] font-semibold uppercase tracking-[0.08em] text-iris-text-muted">
            Actions
          </th>
        </tr>
      </thead>
      <tbody>
        {profiles.map((profile, rowIndex) => {
          const openMenuUp = rowIndex >= Math.ceil(profiles.length / 2);
          const instance = instances.get(profile.id);
          const status = profileStatus(profile, instance);
          const running = Boolean(instance) && instance!.status !== "crashed";
          const proxy = profile.proxy_id ? proxyById.get(profile.proxy_id) : undefined;
          const folder = profile.folder_id ? folderById.get(profile.folder_id) : undefined;
          const tags = orderedTags(profile);
          const counts = taskCounts[profile.id];
          const storage = parseStorage(profile);
          const os = profileOs(profile);
          const expected = profileCountry(profile);
          const countryCode = expected?.code || proxy?.country_code;
          const countryLabel = expected?.name || proxy?.country;

          return (
            <tr
              key={profile.id}
              draggable
              onDragStart={(event) => onDragStart(event, profile.id)}
              onDragEnd={onDragEnd}
              onClick={() => onOpen(profile)}
              className={cn(
                "group relative h-12 transition-[background-color,border-color] duration-150 hover:z-30 [&>td]:border-b [&>td]:border-iris-border/60 [&>td:first-child]:border-l-2 [&>td:first-child]:border-l-transparent hover:bg-iris-bg-hover/70 hover:[&>td:first-child]:border-l-iris-accent",
                selected.has(profile.id) && "bg-iris-accent-soft [&>td:first-child]:border-l-iris-accent",
                running && "bg-iris-success-soft/30"
              )}
            >
              <td className="px-2.5 py-0" onClick={(event) => event.stopPropagation()}>
                <Checkbox
                  checked={selected.has(profile.id)}
                  onChange={(event) => onToggle(profile.id, event.target.checked)}
                  aria-label={`Select ${profile.name}`}
                />
              </td>

              <td className="max-w-[320px] px-2.5 py-0">
                <div className="flex min-w-0 items-center gap-2">
                  <span
                    className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-iris-border bg-iris-bg-subtle text-[16px] leading-none shadow-sm transition-transform duration-200 ease-[var(--iris-ease-spring)] group-hover:scale-105"
                    title={os.label}
                  >
                    <ProfileIconValue icon={profile.icon} fallback={os.emoji} />
                  </span>
                  <div className="min-w-0 flex-1 leading-tight">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation();
                          onEdit(profile);
                        }}
                        className="truncate text-left text-[12.5px] font-semibold tracking-[-0.01em] text-iris-text transition-colors hover:text-iris-accent-hi hover:underline"
                        title={profile.name}
                      >
                        {displayName(profile.name)}
                      </button>
                      <CountryFlag
                        code={countryCode}
                        name={countryLabel}
                        size={15}
                        className="shrink-0"
                        title={countryLabel || "No country set"}
                      />
                      <StatusDot tone={status.tone} pulse={status.pulse} label={status.label} />
                      <span className={cn(
                        "hidden shrink-0 rounded-full px-1.5 py-0.5 text-[9.5px] font-semibold xl:inline",
                        running ? "bg-iris-success-soft text-iris-success" : "bg-iris-bg-hover text-iris-text-muted"
                      )}>
                        {running ? "Running" : "Ready"}
                      </span>
                    </div>
                    {tags.length > 0 && (
                      <div className="mt-[1px] flex min-w-0 items-center gap-1 overflow-hidden">
                        {tags.slice(0, 3).map((tag) => (
                          <TagChip key={tag.id} tag={tag} muted />
                        ))}
                        {tags.length > 3 && (
                          <span className="shrink-0 text-[10px] text-iris-text-muted">+{tags.length - 3}</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </td>

              {columns.map((column) => (
                <td key={column} className={cn("truncate px-2.5 py-0 text-[11.5px] text-iris-text-dim", COL_WIDTH[column])}>
                  {column === "description" && (
                    <span className="block truncate" title={profile.note}>
                      {displayNote(profile.note) || <span className="text-iris-text-muted">—</span>}
                    </span>
                  )}
                  {column === "proxy" && (
                    proxy ? (
                      <span className="inline-flex min-w-0 items-center gap-1.5" title={`${proxy.label} · ${proxy.host}:${proxy.port}`}>
                        <CountryFlag code={proxy.country_code} name={proxy.country} size={14} />
                        <span className="truncate">{proxy.label}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-iris-text-muted">
                        <Zap className="h-3 w-3" />
                        Direct
                      </span>
                    )
                  )}
                  {column === "folder" && (
                    folder ? (
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: folder.color }} />
                        <span className="truncate">{folder.name}</span>
                      </span>
                    ) : (
                      <span className="text-iris-text-muted">Ungrouped</span>
                    )
                  )}
                  {column === "work_time" && <span>{formatDuration(profile.work_time_ms)}</span>}
                  {column === "size" && (
                    <span className="text-iris-text-muted">
                      {storage.sizeKb ? `${Math.max(1, Math.round(storage.sizeKb / 1024))} MB` : "—"}
                    </span>
                  )}
                  {column === "tags" && (
                    tags.length > 0 ? (
                      <span className="flex min-w-0 items-center gap-1 overflow-hidden">
                        {tags.slice(0, 2).map((tag) => (
                          <TagChip key={tag.id} tag={tag} />
                        ))}
                        {tags.length > 2 && (
                          <span className="shrink-0 text-[10px] text-iris-text-muted">+{tags.length - 2}</span>
                        )}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-iris-text-muted">
                        <TagIcon className="h-3 w-3" />
                        No tags
                      </span>
                    )
                  )}
                  {column === "tasks" && (
                    counts && (counts.upcoming || counts.triggered || counts.resolved) ? (
                      <span className="flex items-center gap-1 overflow-hidden whitespace-nowrap">
                        {counts.triggered > 0 && (
                          <span className="rounded bg-iris-warn-soft px-1.5 py-[1px] text-[10px] font-medium text-iris-warn">
                            {counts.triggered} triggered
                          </span>
                        )}
                        {counts.upcoming > 0 && (
                          <span className="rounded bg-iris-info-soft px-1.5 py-[1px] text-[10px] font-medium text-iris-info">
                            {counts.upcoming} upcoming
                          </span>
                        )}
                        {counts.resolved > 0 && (
                          <span className="rounded bg-iris-bg-inset px-1.5 py-[1px] text-[10px] text-iris-text-muted">
                            {counts.resolved} done
                          </span>
                        )}
                      </span>
                    ) : (
                      <span className="text-iris-text-muted">—</span>
                    )
                  )}
                  {column === "launches" && <span>{profile.launch_count ?? 0}</span>}
                  {column === "created" && <span title={new Date(profile.created_at).toLocaleString()}>{formatDate(profile.created_at)}</span>}
                  {column === "cookies" && <span>{storage.cookies ?? "—"}</span>}
                  {column === "id" && (
                    <span className="font-mono text-[10.5px] text-iris-text-muted" title={profile.id}>
                      {profile.id.slice(0, 8)}
                    </span>
                  )}
                </td>
              ))}

              <td
                className={cn(
                  "sticky right-0 z-[1] w-[150px] px-2 py-0",
                  selected.has(profile.id)
                    ? "bg-[color-mix(in_srgb,var(--iris-accent)_9%,var(--iris-bg-base))]"
                    : running
                      ? "bg-[color-mix(in_srgb,var(--iris-success)_7%,var(--iris-bg-base))]"
                      : "bg-iris-bg-base group-hover:bg-iris-bg-hover"
                )}
                onClick={(event) => event.stopPropagation()}
              >
                <div className="flex items-center justify-end gap-1">
                  {instance ? (
                    <button
                      type="button"
                      onClick={() => onStop(profile.id)}
                      title="Stop profile"
                      className="iris-run-btn inline-flex h-7 items-center gap-1.5 rounded-lg bg-iris-accent px-2.5 text-[11px] font-semibold text-iris-accent-ink shadow-sm transition-colors hover:bg-iris-accent-hi"
                    >
                      <Square className="h-2.5 w-2.5" fill="currentColor" />
                      Stop
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onLaunch(profile.id)}
                      title="Launch profile"
                      className="iris-run-btn inline-flex h-7 items-center gap-1.5 rounded-lg border border-iris-accent/45 bg-iris-bg-raised px-2.5 text-[11px] font-semibold text-iris-accent transition-colors hover:bg-iris-accent hover:text-iris-accent-ink"
                    >
                      <Play className="h-2.5 w-2.5" fill="currentColor" />
                      Run
                    </button>
                  )}
                  <IconButton
                    label="Edit profile"
                    variant="ghost"
                    size="sm"
                    className="h-6 w-6"
                    onClick={() => onEdit(profile)}
                  >
                    <Edit className="h-3.5 w-3.5" />
                  </IconButton>
                  <Menu
                    align="right"
                    panelClassName={cn(
                      "max-h-[360px] w-56 overflow-auto",
                      openMenuUp && "top-auto bottom-[calc(100%+6px)]"
                    )}
                    trigger={
                      <IconButton label="More actions" variant="ghost" size="sm" className="h-6 w-6">
                        <MoreHorizontal className="h-4 w-4" />
                      </IconButton>
                    }
                  >
                    <MenuItem icon={<Edit className="h-3.5 w-3.5" />} onSelect={() => onEdit(profile)}>
                      Edit profile
                    </MenuItem>
                    <MenuItem icon={<FileText className="h-3.5 w-3.5" />} onSelect={() => onQuickEdit(profile)}>
                      Quick edit
                    </MenuItem>
                    <MenuItem icon={<Copy className="h-3.5 w-3.5" />} onSelect={() => onClone(profile.id)}>
                      Clone…
                    </MenuItem>
                    <MenuItem icon={<Cookie className="h-3.5 w-3.5" />} onSelect={() => onCookieRobot(profile.id)}>
                      Cookie Robot
                    </MenuItem>
                    <MenuItem icon={<ListChecks className="h-3.5 w-3.5" />} onSelect={() => onTasks(profile.id)}>
                      Tasks
                    </MenuItem>
                    <MenuSeparator />
                    <MenuItem icon={<Share2 className="h-3.5 w-3.5" />} onSelect={() => onShare(profile)}>
                      Share profile
                    </MenuItem>
                    <MenuItem icon={<Download className="h-3.5 w-3.5" />} onSelect={() => onExport(profile.id)}>
                      Export bundle
                    </MenuItem>
                    <MenuItem icon={<Upload className="h-3.5 w-3.5" />} onSelect={() => onImportCookies(profile.id)}>
                      Import cookies
                    </MenuItem>
                    <MenuItem icon={<Shield className="h-3.5 w-3.5" />} onSelect={() => onVerify(profile.id)}>
                      Verify fingerprint
                    </MenuItem>
                    <MenuItem icon={<History className="h-3.5 w-3.5" />} onSelect={() => onHistory(profile.id)}>
                      History
                    </MenuItem>
                    <MenuSeparator />
                    <MenuLabel>Move to folder</MenuLabel>
                    <MenuItem
                      icon={<FolderIcon className="h-3.5 w-3.5" />}
                      onSelect={() => onMove(profile.id, null)}
                      disabled={!profile.folder_id}
                    >
                      Ungrouped
                    </MenuItem>
                    {folders.map((item) => (
                      <MenuItem
                        key={item.id}
                        icon={<FolderIcon className="h-3.5 w-3.5" style={{ color: item.color }} />}
                        onSelect={() => onMove(profile.id, item.id)}
                        disabled={profile.folder_id === item.id}
                      >
                        {item.name}
                      </MenuItem>
                    ))}
                    <MenuSeparator />
                    <MenuItem danger icon={<Trash2 className="h-3.5 w-3.5" />} onSelect={() => onDelete(profile.id)}>
                      Move to Trash
                    </MenuItem>
                  </Menu>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
