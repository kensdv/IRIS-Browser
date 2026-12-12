import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Edit,
  FileArchive,
  FolderOpen,
  Globe,
  Info,
  Plus,
  Puzzle,
  Search,
  Trash2,
  Users
} from "lucide-react";
import {
  Badge,
  Button,
  Checkbox,
  EmptyState,
  IconButton,
  Input,
  Modal,
  PageHeader,
  Table,
  TableSkeleton,
  Toggle
} from "../components/ui";
import { ExtensionDialog } from "../components/extensions/ExtensionDialog";
import type { Extension, Profile } from "../../shared/ipc";

const PROFILE_SCAN_LIMIT = 200;

const sourceMeta: Record<Extension["source"], { label: string; icon: React.ReactNode }> = {
  webstore: { label: "Web Store", icon: <Globe className="h-3 w-3" /> },
  file: { label: "File", icon: <FileArchive className="h-3 w-3" /> },
  folder: { label: "Folder", icon: <FolderOpen className="h-3 w-3" /> }
};

function ExtensionIcon({ extension }: { extension: Extension }) {
  const [broken, setBroken] = useState(false);

  if (extension.icon_url && !broken) {
    return (
      <img
        src={extension.icon_url}
        alt=""
        className="h-7 w-7 shrink-0 rounded-md border border-iris-border bg-iris-bg-inset object-cover"
        onError={() => setBroken(true)}
      />
    );
  }

  return (
    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-iris-border bg-iris-bg-inset text-iris-text-dim">
      <Puzzle className="h-3.5 w-3.5" />
    </span>
  );
}

export function Extensions() {
  const [extensions, setExtensions] = useState<Extension[]>([]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [assignments, setAssignments] = useState<Map<string, Set<string>>>(new Map());
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Extension | null>(null);

  const [managing, setManaging] = useState<Extension | null>(null);
  const [manageSelection, setManageSelection] = useState<Set<string>>(new Set());
  const [manageSearch, setManageSearch] = useState("");
  const [manageSaving, setManageSaving] = useState(false);

  const [assignOpen, setAssignOpen] = useState(false);
  const [assignSelection, setAssignSelection] = useState<Set<string>>(new Set());
  const [assignSearch, setAssignSearch] = useState("");
  const [assignSaving, setAssignSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [extensionData, profileData] = await Promise.all([
        window.iris.extensions.list(),
        window.iris.profiles.list(false)
      ]);

      const scannedProfiles = profileData.slice(0, PROFILE_SCAN_LIMIT);
      const assignmentLists = await Promise.all(
        scannedProfiles.map(async (profile) => {
          try {
            return await window.iris.extensions.assignmentsForProfile(profile.id);
          } catch {
            return [];
          }
        })
      );

      const nextAssignments = new Map<string, Set<string>>();
      scannedProfiles.forEach((profile, index) => {
        const extensionIds = new Set((assignmentLists[index] || []).map((item) => item.extension_id));
        if (extensionIds.size > 0) nextAssignments.set(profile.id, extensionIds);
      });

      setExtensions(extensionData);
      setProfiles(profileData);
      setAssignments(nextAssignments);
      setSelectedIds((current) => {
        const known = new Set(extensionData.map((extension) => extension.id));
        const next = new Set<string>();
        current.forEach((id) => {
          if (known.has(id)) next.add(id);
        });
        return next;
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const assignableProfiles = useMemo(() => profiles.slice(0, PROFILE_SCAN_LIMIT), [profiles]);

  const usageCounts = useMemo(() => {
    const counts = new Map<string, number>();
    assignments.forEach((extensionIds) => {
      extensionIds.forEach((id) => counts.set(id, (counts.get(id) || 0) + 1));
    });
    return counts;
  }, [assignments]);

  const usageNames = useCallback(
    (extensionId: string) =>
      assignableProfiles
        .filter((profile) => assignments.get(profile.id)?.has(extensionId))
        .map((profile) => profile.name),
    [assignableProfiles, assignments]
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return extensions;
    return extensions.filter((extension) => {
      return [extension.name, extension.version, extension.description, extension.url, extension.path, extension.source]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(query));
    });
  }, [extensions, search]);

  const filteredProfiles = useMemo(() => {
    const query = assignSearch.trim().toLowerCase();
    if (!query) return assignableProfiles;
    return assignableProfiles.filter(
      (profile) => profile.name.toLowerCase().includes(query) || profile.id.toLowerCase().includes(query)
    );
  }, [assignableProfiles, assignSearch]);

  const filteredManageProfiles = useMemo(() => {
    const query = manageSearch.trim().toLowerCase();
    if (!query) return assignableProfiles;
    return assignableProfiles.filter(
      (profile) => profile.name.toLowerCase().includes(query) || profile.id.toLowerCase().includes(query)
    );
  }, [assignableProfiles, manageSearch]);

  const allSelected = filtered.length > 0 && filtered.every((extension) => selectedIds.has(extension.id));

  const toggleSelected = (id: string, checked: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const handleSelectAll = (checked: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      filtered.forEach((extension) => {
        if (checked) next.add(extension.id);
        else next.delete(extension.id);
      });
      return next;
    });
  };

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (extension: Extension) => {
    setEditing(extension);
    setDialogOpen(true);
  };

  const handleDelete = async (extension: Extension) => {
    const count = usageCounts.get(extension.id) || 0;
    const message =
      count > 0
        ? `Delete "${extension.name}"? It is assigned to ${count} profile${count === 1 ? "" : "s"} and will be removed from ${count === 1 ? "it" : "them"}.`
        : `Delete "${extension.name}"?`;
    if (!confirm(message)) return;
    await window.iris.extensions.delete(extension.id);
    await load();
  };

  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const affected = ids.reduce((total, id) => total + (usageCounts.get(id) || 0), 0);
    const message =
      affected > 0
        ? `Delete ${ids.length} extension${ids.length === 1 ? "" : "s"}? They are assigned to profiles in ${affected} place${affected === 1 ? "" : "s"} and will be removed.`
        : `Delete ${ids.length} extension${ids.length === 1 ? "" : "s"}?`;
    if (!confirm(message)) return;
    for (const id of ids) {
      await window.iris.extensions.delete(id);
    }
    setSelectedIds(new Set());
    await load();
  };

  const handleToggleAutoUpdate = async (extension: Extension, checked: boolean) => {
    setExtensions((current) =>
      current.map((item) => (item.id === extension.id ? { ...item, auto_update: checked ? 1 : 0 } : item))
    );
    try {
      await window.iris.extensions.update(extension.id, { auto_update: checked ? 1 : 0 });
    } catch {
      await load();
    }
  };

  const openManage = (extension: Extension) => {
    setManaging(extension);
    setManageSearch("");
    const next = new Set<string>();
    assignableProfiles.forEach((profile) => {
      if (assignments.get(profile.id)?.has(extension.id)) next.add(profile.id);
    });
    setManageSelection(next);
  };

  const toggleManageProfile = (profileId: string, checked: boolean) => {
    setManageSelection((current) => {
      const next = new Set(current);
      if (checked) next.add(profileId);
      else next.delete(profileId);
      return next;
    });
  };

  const saveManage = async () => {
    if (!managing) return;
    setManageSaving(true);
    try {
      for (const profile of assignableProfiles) {
        const current = assignments.get(profile.id) || new Set<string>();
        const shouldHave = manageSelection.has(profile.id);
        if (shouldHave === current.has(managing.id)) continue;
        const next = new Set(current);
        if (shouldHave) next.add(managing.id);
        else next.delete(managing.id);
        await window.iris.extensions.setAssignments(profile.id, Array.from(next));
      }
      setManaging(null);
      await load();
    } catch (error) {
      alert(`Could not save assignments: ${(error as Error).message}`);
    } finally {
      setManageSaving(false);
    }
  };

  const openAssign = () => {
    setAssignSelection(new Set());
    setAssignSearch("");
    setAssignOpen(true);
  };

  const toggleAssignProfile = (profileId: string, checked: boolean) => {
    setAssignSelection((current) => {
      const next = new Set(current);
      if (checked) next.add(profileId);
      else next.delete(profileId);
      return next;
    });
  };

  const saveAssign = async () => {
    if (assignSelection.size === 0 || selectedIds.size === 0) return;
    setAssignSaving(true);
    try {
      await window.iris.extensions.batchSetAssignments(
        Array.from(assignSelection),
        Array.from(selectedIds)
      );
      setAssignOpen(false);
      setSelectedIds(new Set());
      await load();
    } catch (error) {
      alert(`Could not assign extensions: ${(error as Error).message}`);
    } finally {
      setAssignSaving(false);
    }
  };

  return (
    <div className="iris-scroll h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[1400px] px-5 pb-10 pt-4">
        <PageHeader
          eyebrow="Customization"
          title="Extensions"
          subtitle={`${extensions.length} extension${extensions.length === 1 ? "" : "s"} · applied on the next profile launch`}
          actions={
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-iris-text-muted" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search extensions..."
                  className="h-8 w-56 pl-8"
                />
              </div>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Add extension
              </Button>
            </>
          }
        />

        <div className="mt-4 flex items-start gap-2 rounded-lg border border-iris-border bg-iris-bg-inset/60 px-3 py-2 text-[11px] leading-relaxed text-iris-text-dim">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-iris-text-muted" />
          <span>
            Extensions are installed when a profile launches. Add or change assignments now — they take effect the
            next time the profile starts.
          </span>
        </div>

        <div className="mt-4 overflow-hidden rounded-lg border border-iris-border bg-iris-bg-raised shadow-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-iris-border px-3 py-2">
            <label className="inline-flex items-center gap-2 text-[11px] text-iris-text-dim">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={(event) => handleSelectAll(event.target.checked)}
                aria-label="Select all extensions"
              />
              Select all
            </label>
            <div className="flex items-center gap-2">
              {selectedIds.size > 0 ? (
                <>
                  <span className="text-[11px] text-iris-text-dim">{selectedIds.size} selected</span>
                  <Button variant="secondary" size="sm" onClick={openAssign}>
                    <Users className="h-3.5 w-3.5" />
                    Assign to profiles
                  </Button>
                  <Button variant="danger" size="sm" onClick={handleBulkDelete}>
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                </>
              ) : (
                <span className="text-[11px] text-iris-text-muted">
                  {filtered.length} shown
                </span>
              )}
            </div>
          </div>

          {loading ? (
            <TableSkeleton rows={5} />
          ) : filtered.length === 0 ? (
            <EmptyState
              className="rounded-none border-0 bg-transparent"
              title={extensions.length === 0 ? "No extensions yet" : "No matching extensions"}
              description={
                extensions.length === 0
                  ? "Add extensions from the Chrome Web Store or from a local .crx, .zip, or unpacked folder, then assign them to profiles."
                  : "Try a different name, version, or source."
              }
              icon={<Puzzle className="h-8 w-8 text-iris-gold" />}
              action={
                extensions.length === 0 ? (
                  <Button onClick={openCreate}>
                    <Plus className="h-4 w-4" />
                    Add extension
                  </Button>
                ) : undefined
              }
              bullets={
                extensions.length === 0
                  ? [
                      { icon: <Globe className="h-3.5 w-3.5" />, text: "Install straight from the Web Store" },
                      { icon: <FileArchive className="h-3.5 w-3.5" />, text: "Load local .crx and .zip files" },
                      { icon: <Users className="h-3.5 w-3.5" />, text: "Assign extensions per profile" }
                    ]
                  : undefined
              }
            />
          ) : (
            <Table
              className="[&_thead_tr]:bg-iris-bg-inset/70 [&_th]:px-3 [&_th]:py-1.5 [&_th]:text-[11px] [&_td]:px-3 [&_td]:py-1.5 [&_td]:text-[12px]"
              columns={[
                { key: "select", label: "" },
                { key: "name", label: "Extension" },
                { key: "version", label: "Version" },
                { key: "source", label: "Source" },
                { key: "autoUpdate", label: "Auto-update" },
                { key: "profiles", label: "Profiles" },
                { key: "actions", label: "" }
              ]}
              data={filtered.map((extension) => {
                const count = usageCounts.get(extension.id) || 0;
                const names = usageNames(extension.id);
                const source = sourceMeta[extension.source] || sourceMeta.file;

                return {
                  select: (
                    <input
                      type="checkbox"
                      checked={selectedIds.has(extension.id)}
                      onChange={(event) => toggleSelected(extension.id, event.target.checked)}
                      aria-label={`Select ${extension.name}`}
                    />
                  ),
                  name: (
                    <div className="flex min-w-0 items-center gap-2">
                      <ExtensionIcon extension={extension} />
                      <div className="min-w-0">
                        <div className="truncate text-[12px] font-medium text-iris-text">{extension.name}</div>
                        <div className="truncate text-[10px] text-iris-text-muted">
                          {extension.description || extension.url || extension.path || "No details"}
                        </div>
                      </div>
                    </div>
                  ),
                  version: extension.version ? (
                    <span className="font-mono text-[11px] text-iris-text-dim">{extension.version}</span>
                  ) : (
                    <span className="text-[11px] text-iris-text-muted">—</span>
                  ),
                  source: (
                    <Badge variant="outline" className="gap-1">
                      {source.icon}
                      {source.label}
                    </Badge>
                  ),
                  autoUpdate: (
                    <Toggle
                      checked={extension.auto_update === 1}
                      onChange={(event) => handleToggleAutoUpdate(extension, event.target.checked)}
                      aria-label={`Toggle auto-update for ${extension.name}`}
                    />
                  ),
                  profiles:
                    count === 0 ? (
                      <span className="text-[11px] text-iris-text-muted">—</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openManage(extension)}
                        title={names.slice(0, 12).join(", ")}
                        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-iris-text-dim transition-colors hover:bg-iris-bg-hover hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold"
                      >
                        <Users className="h-3 w-3" />
                        {count}
                      </button>
                    ),
                  actions: (
                    <div className="flex items-center justify-end gap-1">
                      <IconButton label="Manage profiles" size="sm" onClick={() => openManage(extension)}>
                        <Users className="h-3.5 w-3.5" />
                      </IconButton>
                      <IconButton label="Edit extension" size="sm" onClick={() => openEdit(extension)}>
                        <Edit className="h-3.5 w-3.5" />
                      </IconButton>
                      <IconButton
                        label="Delete extension"
                        size="sm"
                        variant="danger"
                        onClick={() => handleDelete(extension)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </IconButton>
                    </div>
                  )
                };
              })}
            />
          )}
        </div>
      </div>

      <ExtensionDialog
        isOpen={dialogOpen}
        onClose={() => setDialogOpen(false)}
        extension={editing}
        onSaved={load}
      />

      <Modal
        isOpen={Boolean(managing)}
        onClose={() => setManaging(null)}
        title="Manage profiles"
        description={
          managing
            ? `Choose which profiles use ${managing.name}. Changes apply on the next launch.`
            : undefined
        }
        size="lg"
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-iris-text-muted" />
            <Input
              value={manageSearch}
              onChange={(event) => setManageSearch(event.target.value)}
              placeholder="Search profiles..."
              className="pl-8"
            />
          </div>

          <div className="max-h-72 overflow-y-auto rounded-md border border-iris-border bg-iris-bg-base/40">
            {filteredManageProfiles.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-iris-text-muted">No profiles found.</div>
            ) : (
              filteredManageProfiles.map((profile) => (
                <div
                  key={profile.id}
                  className="flex items-center justify-between gap-3 border-b border-iris-border/60 px-3 py-1.5 last:border-b-0 hover:bg-iris-bg-hover"
                >
                  <Checkbox
                    label={profile.name}
                    checked={manageSelection.has(profile.id)}
                    onChange={(event) => toggleManageProfile(profile.id, event.target.checked)}
                  />
                  <span className="text-[10px] uppercase tracking-[0.1em] text-iris-text-muted">
                    {profile.status}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-iris-border pt-3">
            <span className="text-[11px] text-iris-text-dim">
              {manageSelection.size} of {assignableProfiles.length} profiles
            </span>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setManaging(null)}>
                Cancel
              </Button>
              <Button onClick={saveManage} disabled={manageSaving}>
                {manageSaving ? "Saving..." : "Save assignments"}
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Assign to profiles"
        description={`Add ${selectedIds.size} selected extension${selectedIds.size === 1 ? "" : "s"} to profiles. Existing extensions stay assigned.`}
        size="lg"
      >
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-iris-text-muted" />
              <Input
                value={assignSearch}
                onChange={(event) => setAssignSearch(event.target.value)}
                placeholder="Search profiles..."
                className="pl-8"
              />
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() =>
                setAssignSelection(
                  filteredProfiles.every((profile) => assignSelection.has(profile.id))
                    ? new Set()
                    : new Set(filteredProfiles.map((profile) => profile.id))
                )
              }
            >
              {filteredProfiles.length > 0 && filteredProfiles.every((profile) => assignSelection.has(profile.id))
                ? "Clear"
                : "Select all"}
            </Button>
          </div>

          <div className="max-h-72 overflow-y-auto rounded-md border border-iris-border bg-iris-bg-base/40">
            {filteredProfiles.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-iris-text-muted">No profiles found.</div>
            ) : (
              filteredProfiles.map((profile) => (
                <div
                  key={profile.id}
                  className="flex items-center justify-between gap-3 border-b border-iris-border/60 px-3 py-1.5 last:border-b-0 hover:bg-iris-bg-hover"
                >
                  <Checkbox
                    label={profile.name}
                    checked={assignSelection.has(profile.id)}
                    onChange={(event) => toggleAssignProfile(profile.id, event.target.checked)}
                  />
                  <span className="text-[10px] uppercase tracking-[0.1em] text-iris-text-muted">
                    {profile.status}
                  </span>
                </div>
              ))
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-iris-border pt-3">
            <span className="text-[11px] text-iris-text-dim">
              {assignSelection.size} profile{assignSelection.size === 1 ? "" : "s"} selected
            </span>
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setAssignOpen(false)}>
                Cancel
              </Button>
              <Button
                onClick={saveAssign}
                disabled={assignSaving || assignSelection.size === 0 || selectedIds.size === 0}
              >
                {assignSaving ? "Assigning..." : "Assign extensions"}
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
