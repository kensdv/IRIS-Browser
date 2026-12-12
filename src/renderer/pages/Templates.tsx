import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Edit,
  Fingerprint,
  Folder as FolderIcon,
  LayoutTemplate,
  Lock,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Shield,
  Tag as TagIcon,
  Trash2,
  Zap
} from "lucide-react";
import {
  Badge,
  Button,
  Checkbox,
  EmptyState,
  IconButton,
  Menu,
  MenuItem,
  MenuSeparator,
  PageHeader,
  Toggle
} from "../components/ui";
import {
  TemplateEditor,
  TemplateIcon,
  mergeFingerprint,
  parseFingerprintOverrides,
  parseStringArray,
  summarizeFixed
} from "../components/templates/TemplateEditor";
import { useToast } from "../components/ToastHost";
import { cn } from "../lib/utils";
import type {
  Extension,
  FingerprintPreset,
  Folder,
  Profile,
  Proxy,
  Tag,
  Template
} from "../../shared/ipc";

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function nextProfileName(pattern: string, templateName: string, profiles: Profile[]): string {
  const raw = (pattern || "").trim() || templateName;
  const hasToken = raw.includes("{n}");
  const prefix = hasToken ? raw.slice(0, raw.indexOf("{n}")).trim() : raw.trim();
  let highest = 0;
  const matcher = new RegExp(`^${escapeRegExp(prefix)}\\s*(\\d+)$`, "i");
  for (const profile of profiles) {
    const match = matcher.exec(profile.name);
    if (match) highest = Math.max(highest, Number(match[1]));
  }
  const number = String(highest + 1).padStart(2, "0");
  return hasToken ? raw.replace(/\{n\}/g, number) : `${prefix} ${number}`;
}

function templateOsLabel(template: Template): string {
  if (template.os) {
    return template.os_version ? `${template.os} ${template.os_version}` : template.os;
  }
  const fp = parseFingerprintOverrides(template.fingerprint_json);
  if (fp.platform) {
    const platform = String(fp.platform).toLowerCase();
    if (platform.includes("mac")) return "macOS";
    if (platform.includes("linux")) return "Linux";
    if (platform.includes("win")) return "Windows";
  }
  return "Random";
}

function proxyLabel(template: Template, proxies: Proxy[]): string {
  const ids = parseStringArray(template.proxy_ids_json);
  if (!ids.length && template.proxy_id) ids.push(template.proxy_id);
  if (!ids.length) return "Direct";
  const resolved = ids
    .map((id) => proxies.find((proxy) => proxy.id === id))
    .filter((proxy): proxy is Proxy => Boolean(proxy));
  if (!resolved.length) return `${ids.length} assigned`;
  if (resolved.length === 1) return resolved[0].label;
  return `${resolved[0].label} +${resolved.length - 1}`;
}

export function Templates() {
  const { showToast } = useToast();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [proxies, setProxies] = useState<Proxy[]>([]);
  const [presets, setPresets] = useState<FingerprintPreset[]>([]);
  const [extensions, setExtensions] = useState<Extension[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<Template | null>(null);
  const [creatingId, setCreatingId] = useState<string | null>(null);

  const load = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      const [templateData, folderData, tagData, proxyData, presetData, extensionData] = await Promise.all([
        window.iris.templates.list(),
        window.iris.folders.list(),
        window.iris.tags.list(),
        window.iris.proxies.list(),
        window.iris.fingerprint.getPresets(),
        window.iris.extensions.list()
      ]);
      setTemplates(templateData);
      setFolders(folderData);
      setTags(tagData);
      setProxies(proxyData);
      setPresets(presetData);
      setExtensions(extensionData);
      setSelectedIds((current) => {
        const valid = new Set(templateData.map((template) => template.id));
        return new Set([...current].filter((id) => valid.has(id)));
      });
    } catch (error) {
      showToast("error", `Could not load templates: ${(error as Error).message}`);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const handleCreate = () => {
      setEditingTemplate(null);
      setEditorOpen(true);
    };
    const handleRefresh = () => load(true);
    window.addEventListener("iris:create-template", handleCreate);
    window.addEventListener("iris:refresh", handleRefresh);
    return () => {
      window.removeEventListener("iris:create-template", handleCreate);
      window.removeEventListener("iris:refresh", handleRefresh);
    };
  }, [load]);

  const folderName = useMemo(() => {
    const map = new Map(folders.map((folder) => [folder.id, folder.name]));
    return (id?: string) => (id ? map.get(id) || "Unknown folder" : "Ungrouped");
  }, [folders]);

  const tagList = useMemo(() => {
    const map = new Map(tags.map((tag) => [tag.id, tag]));
    return (template: Template) =>
      parseStringArray(template.tag_ids_json)
        .map((id) => map.get(id))
        .filter((tag): tag is Tag => Boolean(tag));
  }, [tags]);

  const openCreate = () => {
    setEditingTemplate(null);
    setEditorOpen(true);
  };

  const openEdit = (template: Template) => {
    setEditingTemplate(template);
    setEditorOpen(true);
  };

  const handleSaved = (saved: Template) => {
    setEditorOpen(false);
    setEditingTemplate(null);
    showToast("success", `Template "${saved.name}" saved`);
    load();
  };

  const handleToggleActive = async (template: Template, active: boolean) => {
    try {
      await window.iris.templates.setActive(template.id, active);
      await load();
      showToast(
        "success",
        active ? `"${template.name}" is now the active template` : `"${template.name}" deactivated`
      );
    } catch (error) {
      showToast("error", `Could not update active template: ${(error as Error).message}`);
    }
  };

  const handleDelete = async (template: Template) => {
    if (!confirm(`Delete template "${template.name}"?`)) return;
    try {
      if (template.active) {
        await window.iris.templates.setActive(template.id, false);
      }
      await window.iris.templates.delete(template.id);
      setSelectedIds((current) => {
        const next = new Set(current);
        next.delete(template.id);
        return next;
      });
      await load();
      showToast("success", `Template "${template.name}" deleted`);
    } catch (error) {
      showToast("error", `Could not delete template: ${(error as Error).message}`);
    }
  };

  const handleBulkDelete = async () => {
    const ids = [...selectedIds];
    if (!ids.length) return;
    if (!confirm(`Delete ${ids.length} template${ids.length === 1 ? "" : "s"}?`)) return;
    try {
      for (const id of ids) {
        const template = templates.find((item) => item.id === id);
        if (template?.active) {
          await window.iris.templates.setActive(id, false);
        }
        await window.iris.templates.delete(id);
      }
      setSelectedIds(new Set());
      await load();
      showToast("success", `${ids.length} template${ids.length === 1 ? "" : "s"} deleted`);
    } catch (error) {
      showToast("error", `Could not delete templates: ${(error as Error).message}`);
    }
  };

  const handleCreateFromTemplate = async (template: Template) => {
    setCreatingId(template.id);
    try {
      const [profiles, base] = await Promise.all([
        window.iris.profiles.list(),
        window.iris.fingerprint.generate(
          template.fingerprint_mode === "preset" && template.fingerprint_preset_id ? "preset" : "random",
          template.fingerprint_mode === "preset" ? template.fingerprint_preset_id || undefined : undefined
        )
      ]);

      const overrides = parseFingerprintOverrides(template.fingerprint_json);
      const namePattern = typeof overrides.namePattern === "string" ? overrides.namePattern : "";
      const name = nextProfileName(namePattern, template.name, profiles);
      const fingerprint = mergeFingerprint(base, overrides);

      const proxyIds = parseStringArray(template.proxy_ids_json);
      const chosenProxy =
        proxyIds.length > 0
          ? proxyIds[Math.floor(Math.random() * proxyIds.length)]
          : template.proxy_id;

      const startUrls = parseStringArray(template.start_urls_json);
      const extensionIds = parseStringArray(template.extensions_json);

      const created = await window.iris.profiles.create({
        name,
        note: template.note,
        folder_id: template.folder_id,
        proxy_id: chosenProxy,
        fingerprint_mode: "manual",
        fingerprint_json: JSON.stringify(fingerprint),
        start_url: startUrls[0],
        start_urls_json: template.start_urls_json,
        bookmarks_json: template.bookmarks_json,
        storage_json: template.storage_json,
        dns: template.dns,
        flags: template.flags,
        disable_images_kb: template.disable_images_kb,
        local_cache: template.local_cache,
        protect_api_delete: template.protect_api_delete,
        password_hash: template.password_hash,
        password_protected: template.password_hash ? 1 : 0,
        template_id: template.id,
        icon: template.icon,
        extensions_json: template.extensions_json
      });

      for (const tagId of parseStringArray(template.tag_ids_json)) {
        await window.iris.profiles.addTag(created.id, tagId);
      }
      if (extensionIds.length) {
        await window.iris.extensions.setAssignments(created.id, extensionIds);
      }
      await window.iris.log.add(created.id, "profile_created", `Created from template: ${template.name}`);

      window.dispatchEvent(new CustomEvent("iris:data-changed"));
      showToast("success", `Profile "${created.name}" created from template`);
      window.location.hash = "#/profiles";
    } catch (error) {
      showToast("error", `Could not create profile: ${(error as Error).message}`);
    } finally {
      setCreatingId(null);
    }
  };

  const handleSelectAll = (checked: boolean) => {
    setSelectedIds(checked ? new Set(templates.map((template) => template.id)) : new Set());
  };

  const handleSelect = (id: string, checked: boolean) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const allSelected = templates.length > 0 && selectedIds.size === templates.length;

  return (
    <div className="iris-scroll h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-[1400px] px-5 pb-10 pt-4">
        <PageHeader
          eyebrow="Reusable setups"
          title="Templates"
          subtitle={`${templates.length} template${templates.length === 1 ? "" : "s"}`}
          actions={
            <>
              <Button variant="ghost" onClick={() => load(true)} disabled={refreshing}>
                <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
                Refresh
              </Button>
              <Button onClick={openCreate}>
                <Plus className="h-4 w-4" />
                Create Template
              </Button>
            </>
          }
        />

        {templates.some((template) => template.active) && (
          <div className="mt-4 flex items-center gap-2 rounded-md border border-iris-accent/30 bg-iris-accent-soft/50 px-3 py-2 text-[12px] text-iris-text-dim">
            <Zap className="h-3.5 w-3.5 text-iris-gold" />
            <span>
              Active template:{" "}
              <span className="font-medium text-iris-text">
                {templates.find((template) => template.active)?.name}
              </span>{" "}
              — used by Quick Profile.
            </span>
          </div>
        )}

        <div className="mt-5">
          {loading ? (
            <div className="rounded-lg border border-iris-border bg-iris-bg-raised px-4 py-10 text-center text-sm text-iris-text-dim shadow-card">
              Loading templates…
            </div>
          ) : templates.length === 0 ? (
            <EmptyState
              title="No templates yet"
              description="Templates bundle a fingerprint, proxies, folder, tags and extensions so you can create consistent profiles in one click."
              icon={<LayoutTemplate className="h-8 w-8 text-iris-gold" />}
              action={
                <Button onClick={openCreate}>
                  <Plus className="h-4 w-4" />
                  Create Template
                </Button>
              }
              bullets={[
                { icon: <Fingerprint className="h-3.5 w-3.5" />, text: "Lock a fingerprint or randomize each field" },
                { icon: <Shield className="h-3.5 w-3.5" />, text: "Assign proxies and VPNs at random" },
                { icon: <TagIcon className="h-3.5 w-3.5" />, text: "Auto-file into folders with tags" }
              ]}
            />
          ) : (
            <div className="overflow-hidden rounded-lg border border-iris-border bg-iris-bg-raised shadow-card">
              <div className="flex items-center justify-between border-b border-iris-border px-3 py-2">
                <Checkbox
                  label="Select all"
                  checked={allSelected}
                  onChange={(event) => handleSelectAll(event.target.checked)}
                />
                {selectedIds.size > 0 && (
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-iris-text-dim">{selectedIds.size} selected</span>
                    <Button variant="danger" size="sm" onClick={handleBulkDelete}>
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </Button>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-iris-border bg-iris-bg-inset/70">
                      <th className="w-10 px-3 py-2" aria-label="Select" />
                      <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-dim">
                        Name
                      </th>
                      <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-dim">
                        OS
                      </th>
                      <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-dim">
                        Fixed values
                      </th>
                      <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-dim">
                        Folder
                      </th>
                      <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-dim">
                        Proxy / VPN
                      </th>
                      <th className="px-3 py-2 text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-dim">
                        Tags
                      </th>
                      <th className="px-3 py-2 text-center text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-dim">
                        Password
                      </th>
                      <th className="px-3 py-2 text-right text-[11px] font-medium uppercase tracking-[0.08em] text-iris-text-dim">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {templates.map((template) => {
                      const fixed = summarizeFixed(template);
                      const templateTags = tagList(template);
                      const isCreating = creatingId === template.id;
                      return (
                        <tr
                          key={template.id}
                          onClick={() => openEdit(template)}
                          className="cursor-pointer border-b border-iris-border/70 transition-colors last:border-b-0 hover:bg-iris-bg-hover"
                        >
                          <td className="px-3 py-2" onClick={(event) => event.stopPropagation()}>
                            <Checkbox
                              checked={selectedIds.has(template.id)}
                              onChange={(event) => handleSelect(template.id, event.target.checked)}
                            />
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex items-center gap-2.5">
                              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-iris-border bg-iris-bg-inset text-iris-gold">
                                <TemplateIcon name={template.icon} className="h-4 w-4" />
                              </span>
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="truncate text-[13px] font-medium text-iris-text">
                                    {template.name}
                                  </span>
                                  {template.active === 1 && <Badge variant="gold">Active</Badge>}
                                </div>
                                <div className="mt-0.5 flex items-center gap-1.5">
                                  <span
                                    className="text-[10px] text-iris-text-muted"
                                    onClick={(event) => event.stopPropagation()}
                                  >
                                    <Toggle
                                      checked={template.active === 1}
                                      onChange={(event) =>
                                        handleToggleActive(template, event.target.checked)
                                      }
                                      aria-label={`Set ${template.name} active`}
                                    />
                                  </span>
                                  <span className="text-[10px] text-iris-text-muted">
                                    {template.active === 1 ? "Active" : "Inactive"}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-[12px] text-iris-text-dim">
                            {templateOsLabel(template)}
                          </td>
                          <td className="px-3 py-2">
                            {fixed.length === 0 ? (
                              <span className="text-[11px] text-iris-text-muted">All random</span>
                            ) : (
                              <div className="flex max-w-[260px] flex-wrap gap-1">
                                {fixed.slice(0, 3).map((item) => (
                                  <Badge key={item} variant="outline">
                                    {item}
                                  </Badge>
                                ))}
                                {fixed.length > 3 && (
                                  <Badge variant="muted">+{fixed.length - 3}</Badge>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-[12px] text-iris-text-dim">
                            <div className="flex items-center gap-1.5">
                              <FolderIcon className="h-3.5 w-3.5 text-iris-text-muted" />
                              <span className="truncate">{folderName(template.folder_id)}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2 text-[12px] text-iris-text-dim">
                            <div className="flex items-center gap-1.5">
                              <Shield className="h-3.5 w-3.5 text-iris-text-muted" />
                              <span className="truncate">{proxyLabel(template, proxies)}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2">
                            {templateTags.length === 0 ? (
                              <span className="text-[11px] text-iris-text-muted">—</span>
                            ) : (
                              <div className="flex max-w-[180px] flex-wrap gap-1">
                                {templateTags.slice(0, 2).map((tag) => (
                                  <span
                                    key={tag.id}
                                    className="rounded-full border px-1.5 py-0.5 text-[10px]"
                                    style={{
                                      color: tag.color,
                                      borderColor: `${tag.color}55`,
                                      backgroundColor: `${tag.color}18`
                                    }}
                                  >
                                    {tag.name}
                                  </span>
                                ))}
                                {templateTags.length > 2 && (
                                  <span className="text-[10px] text-iris-text-muted">
                                    +{templateTags.length - 2}
                                  </span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-center">
                            {template.password_hash ? (
                              <Lock className="mx-auto h-3.5 w-3.5 text-iris-gold" aria-label="Password set" />
                            ) : (
                              <span className="text-[11px] text-iris-text-muted">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2" onClick={(event) => event.stopPropagation()}>
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={() => handleCreateFromTemplate(template)}
                                disabled={isCreating}
                                title="Create a profile from this template"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                {isCreating ? "Creating…" : "Profile"}
                              </Button>
                              <IconButton
                                label="Edit template"
                                size="sm"
                                onClick={() => openEdit(template)}
                              >
                                <Edit className="h-3.5 w-3.5" />
                              </IconButton>
                              <IconButton
                                label="Delete template"
                                size="sm"
                                variant="danger"
                                onClick={() => handleDelete(template)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </IconButton>
                              <Menu
                                trigger={
                                  <IconButton label="Template actions" size="sm">
                                    <MoreHorizontal className="h-4 w-4" />
                                  </IconButton>
                                }
                              >
                                <MenuItem
                                  icon={<Zap className="h-3.5 w-3.5" />}
                                  onSelect={() => handleCreateFromTemplate(template)}
                                  disabled={isCreating}
                                >
                                  Create profile from template
                                </MenuItem>
                                <MenuItem
                                  icon={<Zap className="h-3.5 w-3.5" />}
                                  onSelect={() => handleToggleActive(template, template.active !== 1)}
                                >
                                  {template.active === 1 ? "Deactivate template" : "Set as active"}
                                </MenuItem>
                                <MenuItem icon={<Edit className="h-3.5 w-3.5" />} onSelect={() => openEdit(template)}>
                                  Edit template
                                </MenuItem>
                                <MenuSeparator />
                                <MenuItem
                                  icon={<Trash2 className="h-3.5 w-3.5" />}
                                  danger
                                  onSelect={() => handleDelete(template)}
                                >
                                  Delete template
                                </MenuItem>
                              </Menu>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      <TemplateEditor
        isOpen={editorOpen}
        template={editingTemplate}
        folders={folders}
        tags={tags}
        proxies={proxies}
        presets={presets}
        extensions={extensions}
        onClose={() => {
          setEditorOpen(false);
          setEditingTemplate(null);
        }}
        onSaved={handleSaved}
      />
    </div>
  );
}
