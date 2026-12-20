import React, { useMemo } from "react";
import {
  Check,
  ChevronDown,
  Filter,
  FolderPlus,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Tag as TagIcon,
  Trash2,
  X
} from "lucide-react";
import { Button, IconButton, Input, Menu, MenuItem, MenuSeparator, Select } from "../ui";
import { cn } from "../../lib/utils";
import type { Folder, Proxy, Tag } from "../../../shared/ipc";
import type { ProfileWithTags } from "./ProfileTable";
import { ColumnEditor } from "./ColumnEditor";
import type { ColumnKey } from "./ProfileTable";

export type SortKey =
  | "newest"
  | "oldest"
  | "name_asc"
  | "name_desc"
  | "last_launched"
  | "status";

export type ProxyFilter = "all" | "none" | string;
export type PasswordFilter = "all" | "set" | "not_set";
export type StatusFilter = "all" | "running" | "not_running" | "error";
export type TaskFilter = "all" | "upcoming" | "triggered" | "resolved" | "not_set";

export const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "name_asc", label: "Name A–Z" },
  { value: "name_desc", label: "Name Z–A" },
  { value: "last_launched", label: "Last launched" },
  { value: "status", label: "Status" }
];

/* -------------------------------------------------------------------------- */
/* Folder tabs                                                                */
/* -------------------------------------------------------------------------- */

interface FolderTabsProps {
  folders: Folder[];
  profiles: ProfileWithTags[];
  selectedFolderId: string;
  onSelect: (folderId: string) => void;
  onDropProfile: (folderId: string | null) => void;
  onCreate: () => void;
  onRename: (folder: Folder) => void;
  onDelete: (folder: Folder) => void;
}

export function FolderTabs({
  folders,
  profiles,
  selectedFolderId,
  onSelect,
  onDropProfile,
  onCreate,
  onRename,
  onDelete
}: FolderTabsProps) {
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    let ungrouped = 0;
    for (const profile of profiles) {
      if (profile.folder_id) map.set(profile.folder_id, (map.get(profile.folder_id) || 0) + 1);
      else ungrouped += 1;
    }
    return { map, ungrouped };
  }, [profiles]);

  const activeFolder = folders.find((folder) => folder.id === selectedFolderId);

  const tab = (id: string, label: string, count: number, color?: string) => {
    const active = selectedFolderId === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => onSelect(id)}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          event.preventDefault();
          onDropProfile(id === "all" || id === "ungrouped" ? null : id);
        }}
        title={`${label} (${count})`}
        className={cn(
          "inline-flex h-7 max-w-[180px] shrink-0 items-center gap-1.5 overflow-hidden rounded-lg border px-2.5 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent",
          active
            ? "border-iris-accent/35 bg-iris-accent-soft text-iris-accent shadow-sm"
            : "border-transparent text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text"
        )}
      >
        {color && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <span
          className={cn(
            "shrink-0 text-[10px] tabular-nums",
            active ? "text-iris-text-dim" : "text-iris-text-muted"
          )}
        >
          {count}
        </span>
      </button>
    );
  };

  return (
    <div className="flex min-w-0 items-center gap-1">
      <div className="iris-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
        {tab("all", "All", profiles.length)}
        {folders.map((folder) => tab(folder.id, folder.name, counts.map.get(folder.id) || 0, folder.color))}
        {tab("ungrouped", "Ungrouped", counts.ungrouped)}
      </div>

      <Menu
        align="right"
        panelClassName="w-52"
        trigger={
          <IconButton label="Folder actions" variant="ghost" size="sm">
            <Plus className="h-4 w-4" />
          </IconButton>
        }
      >
        <MenuItem icon={<FolderPlus className="h-3.5 w-3.5" />} onSelect={onCreate}>
          New folder
        </MenuItem>
        <MenuItem
          icon={<Pencil className="h-3.5 w-3.5" />}
          disabled={!activeFolder}
          onSelect={() => activeFolder && onRename(activeFolder)}
        >
          Rename folder
        </MenuItem>
        <MenuItem
          danger
          icon={<Trash2 className="h-3.5 w-3.5" />}
          disabled={!activeFolder}
          onSelect={() => activeFolder && onDelete(activeFolder)}
        >
          Delete folder
        </MenuItem>
      </Menu>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Toolbar                                                                    */
/* -------------------------------------------------------------------------- */

interface ProfileFiltersProps {
  search: string;
  onSearch: (value: string) => void;
  tags: Tag[];
  selectedTagIds: Set<string>;
  noTags: boolean;
  onToggleTag: (tagId: string) => void;
  onToggleNoTags: () => void;
  onClearTags: () => void;
  proxies: Proxy[];
  proxyFilter: ProxyFilter;
  onProxyFilter: (value: ProxyFilter) => void;
  passwordFilter: PasswordFilter;
  onPasswordFilter: (value: PasswordFilter) => void;
  statusFilter: StatusFilter;
  onStatusFilter: (value: StatusFilter) => void;
  taskFilter: TaskFilter;
  onTaskFilter: (value: TaskFilter) => void;
  sortKey: SortKey;
  onSortKey: (value: SortKey) => void;
  onRefresh: () => void;
  columns: ColumnKey[];
  onColumnsChange: (columns: ColumnKey[]) => void;
  onResetColumns: () => void;
  activeFilterCount: number;
  onResetFilters: () => void;
}

export function ProfileFilters({
  search,
  onSearch,
  tags,
  selectedTagIds,
  noTags,
  onToggleTag,
  onToggleNoTags,
  onClearTags,
  proxies,
  proxyFilter,
  onProxyFilter,
  passwordFilter,
  onPasswordFilter,
  statusFilter,
  onStatusFilter,
  taskFilter,
  onTaskFilter,
  sortKey,
  onSortKey,
  onRefresh,
  columns,
  onColumnsChange,
  onResetColumns,
  activeFilterCount,
  onResetFilters
}: ProfileFiltersProps) {
  const proxyOptions = [
    { value: "all", label: "Any proxy" },
    { value: "none", label: "Direct (no proxy)" },
    ...proxies.map((proxy) => ({
      value: proxy.id,
      label: `${proxy.country_code ? `${proxy.country_code.toUpperCase()} · ` : ""}${proxy.label}`
    }))
  ];

  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-iris-border bg-iris-bg-base px-4 py-2">
      <div className="relative min-w-[220px] flex-1">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-iris-text-muted" />
        <Input
          id="profiles-search"
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          placeholder="Search by name, ID, tags..."
          className="h-8 pl-8 pr-8"
          aria-label="Search profiles"
        />
        {search && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => onSearch("")}
            className="absolute right-2 top-1/2 grid h-4 w-4 -translate-y-1/2 place-items-center rounded text-iris-text-muted hover:bg-iris-bg-hover hover:text-iris-text"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      <Menu
        align="left"
        panelClassName="w-64 p-2"
        trigger={
          <Button variant="secondary" size="sm" className={cn(selectedTagIds.size > 0 && "border-iris-accent-hi/60")}>
            <TagIcon className="h-3.5 w-3.5" />
            Tags
            {selectedTagIds.size > 0 && (
              <span className="rounded bg-iris-accent px-1.5 text-[10px] font-semibold text-iris-accent-ink">
                {selectedTagIds.size}
              </span>
            )}
            <ChevronDown className="h-3 w-3 text-iris-text-muted" />
          </Button>
        }
      >
        <div className="px-1 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-iris-text-muted">
          Filter by tags (all selected)
        </div>
        <div className="max-h-64 overflow-auto">
          <button
            type="button"
            onClick={onToggleNoTags}
            className={cn(
              "flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-[12px] transition-colors hover:bg-iris-bg-hover",
              noTags ? "text-iris-text" : "text-iris-text-dim"
            )}
          >
            <span
              className={cn(
                "grid h-3.5 w-3.5 place-items-center rounded border",
                noTags ? "border-iris-accent bg-iris-accent text-iris-accent-ink" : "border-iris-border"
              )}
            >
              {noTags && <Check className="h-2.5 w-2.5" />}
            </span>
            <span className="flex-1">No tags</span>
          </button>
          {tags.map((tag) => {
            const active = selectedTagIds.has(tag.id);
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() => onToggleTag(tag.id)}
                className={cn(
                  "flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-[12px] transition-colors hover:bg-iris-bg-hover",
                  active ? "text-iris-text" : "text-iris-text-dim"
                )}
              >
                <span
                  className={cn(
                    "grid h-3.5 w-3.5 shrink-0 place-items-center rounded border",
                    active ? "border-iris-accent bg-iris-accent text-iris-accent-ink" : "border-iris-border"
                  )}
                  style={!active ? { borderColor: `${tag.color}66` } : undefined}
                >
                  {active && <Check className="h-2.5 w-2.5" />}
                </span>
                <span
                  className="flex-1 truncate rounded px-1.5 py-[1px] text-[11px] font-medium"
                  style={{ color: tag.color, backgroundColor: `${tag.color}14` }}
                >
                  {tag.name}
                </span>
              </button>
            );
          })}
          {tags.length === 0 && (
            <div className="px-1.5 py-2 text-[11px] text-iris-text-muted">No tags created yet.</div>
          )}
        </div>
        <div className="mt-1.5 border-t border-iris-border pt-1.5">
          <button
            type="button"
            onClick={onClearTags}
            disabled={selectedTagIds.size === 0 && !noTags}
            className="w-full rounded px-1.5 py-1 text-left text-[11px] text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text disabled:opacity-40"
          >
            Clear all
          </button>
        </div>
      </Menu>

      <Menu
        align="left"
        panelClassName="w-64 space-y-2 p-2.5"
        trigger={
          <Button
            variant="secondary"
            size="sm"
            className={cn(activeFilterCount > 0 && "border-iris-accent-hi/60")}
          >
            <Filter className="h-3.5 w-3.5" />
            Filters
            {activeFilterCount > 0 && (
              <span className="rounded bg-iris-accent px-1.5 text-[10px] font-semibold text-iris-accent-ink">
                {activeFilterCount}
              </span>
            )}
          </Button>
        }
      >
        <FilterField label="Proxy / VPN">
          <Select
            value={proxyFilter}
            onChange={(event) => onProxyFilter(event.target.value)}
            options={proxyOptions}
            className="h-7 text-xs"
            aria-label="Filter by proxy"
          />
        </FilterField>
        <FilterField label="Password">
          <Select
            value={passwordFilter}
            onChange={(event) => onPasswordFilter(event.target.value as PasswordFilter)}
            options={[
              { value: "all", label: "All profiles" },
              { value: "set", label: "Password set" },
              { value: "not_set", label: "Password not set" }
            ]}
            className="h-7 text-xs"
            aria-label="Filter by password"
          />
        </FilterField>
        <FilterField label="Status">
          <Select
            value={statusFilter}
            onChange={(event) => onStatusFilter(event.target.value as StatusFilter)}
            options={[
              { value: "all", label: "All statuses" },
              { value: "not_running", label: "Not running" },
              { value: "running", label: "Running" },
              { value: "error", label: "Error" }
            ]}
            className="h-7 text-xs"
            aria-label="Filter by status"
          />
        </FilterField>
        <FilterField label="Tasks">
          <Select
            value={taskFilter}
            onChange={(event) => onTaskFilter(event.target.value as TaskFilter)}
            options={[
              { value: "all", label: "All profiles" },
              { value: "upcoming", label: "Upcoming tasks" },
              { value: "triggered", label: "Triggered tasks" },
              { value: "resolved", label: "Resolved tasks" },
              { value: "not_set", label: "No tasks" }
            ]}
            className="h-7 text-xs"
            aria-label="Filter by tasks"
          />
        </FilterField>
        <MenuSeparator />
        <button
          type="button"
          onClick={onResetFilters}
          className="w-full rounded px-1.5 py-1 text-left text-[11px] text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text"
        >
          Reset filters
        </button>
      </Menu>

      <div className="ml-auto flex items-center gap-1.5">
        <Select
          value={sortKey}
          onChange={(event) => onSortKey(event.target.value as SortKey)}
          options={SORT_OPTIONS}
          className="h-8 w-36 text-xs"
          aria-label="Sort profiles"
        />
        <IconButton label="Refresh profiles" variant="outline" size="sm" onClick={onRefresh}>
          <RefreshCw className="h-3.5 w-3.5" />
        </IconButton>
        <ColumnEditor columns={columns} onChange={onColumnsChange} onReset={onResetColumns} />
      </div>
    </div>
  );
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-iris-text-muted">{label}</span>
      {children}
    </label>
  );
}
