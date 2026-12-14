import React, { useState } from "react";
import { FolderPlus, Link2, Plus } from "lucide-react";
import { Button, Input, Select, Textarea } from "../../ui";
import { IconPicker } from "./IconPicker";
import { ProxySelector } from "./ProxySelector";
import { TagSelector } from "./TagSelector";
import { StorageTab, type StorageSettings } from "./StorageTab";
import { AdditionalTab } from "./AdditionalTab";
import type { Folder, Proxy, Tag, Template } from "../../../../shared/ipc";
import { PROFILE_NAME_MAX, PROFILE_NOTE_MAX } from "../../../../shared/limits";

interface GeneralTabProps {
  icon: string;
  onIconChange: (icon: string) => void;
  name: string;
  onNameChange: (name: string) => void;
  nameError?: string;
  note: string;
  onNoteChange: (note: string) => void;
  templates: Template[];
  templateId: string;
  onTemplateChange: (id: string) => void;
  folders: Folder[];
  folderId: string;
  onFolderChange: (id: string) => void;
  onCreateFolder: (name: string) => Promise<Folder | null>;
  proxies: Proxy[];
  proxyId: string;
  onProxyChange: (id: string) => void;
  onProxyCreated: (proxy: Proxy) => void;
  tags: Tag[];
  selectedTagIds: Set<string>;
  pinnedTagId: string;
  onTagIdsChange: (ids: Set<string>) => void;
  onPinTagChange: (id: string) => void;
  onCreateTag: (name: string, color: string) => Promise<Tag | null>;
  startUrls: string;
  onStartUrlsChange: (value: string) => void;
  bookmarks: string;
  onBookmarksChange: (value: string) => void;
  storage: StorageSettings;
  onStorageChange: (value: StorageSettings) => void;
  dns: string;
  flags: string;
  disableImagesKb: number;
  localCache: boolean;
  protectApiDelete: boolean;
  onDnsChange: (value: string) => void;
  onFlagsChange: (value: string) => void;
  onDisableImagesChange: (value: number) => void;
  onLocalCacheChange: (value: boolean) => void;
  onProtectApiDeleteChange: (value: boolean) => void;
}

function countLines(value: string): number {
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean).length;
}

export function GeneralTab(props: GeneralTabProps) {
  const {
    icon,
    onIconChange,
    name,
    onNameChange,
    nameError,
    note,
    onNoteChange,
    templates,
    templateId,
    onTemplateChange,
    folders,
    folderId,
    onFolderChange,
    onCreateFolder,
    proxies,
    proxyId,
    onProxyChange,
    onProxyCreated,
    tags,
    selectedTagIds,
    pinnedTagId,
    onTagIdsChange,
    onPinTagChange,
    onCreateTag,
    startUrls,
    onStartUrlsChange,
    bookmarks,
    onBookmarksChange,
    storage,
    onStorageChange,
    dns,
    flags,
    disableImagesKb,
    localCache,
    protectApiDelete,
    onDnsChange,
    onFlagsChange,
    onDisableImagesChange,
    onLocalCacheChange,
    onProtectApiDeleteChange
  } = props;

  const [folderCreating, setFolderCreating] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [folderSaving, setFolderSaving] = useState(false);

  const startCount = countLines(startUrls);
  const bookmarkCount = countLines(bookmarks);

  const handleCreateFolder = async () => {
    const value = newFolderName.trim();
    if (!value || folderSaving) return;
    setFolderSaving(true);
    try {
      const folder = await onCreateFolder(value);
      if (folder) {
        onFolderChange(folder.id);
        setNewFolderName("");
        setFolderCreating(false);
      }
    } finally {
      setFolderSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-iris-text-dim">Identity</h3>
        <IconPicker value={icon} onChange={onIconChange} />

        <div className="grid gap-3 sm:grid-cols-2">
          <Input
            label={`Profile name (${name.length}/${PROFILE_NAME_MAX})`}
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="Profile name"
            error={nameError}
            maxLength={PROFILE_NAME_MAX}
            required
          />
          <Select
            label="Template"
            value={templateId}
            onChange={(e) => onTemplateChange(e.target.value)}
            options={[
              { value: "", label: "No template" },
              ...templates.map((template) => ({ value: template.id, label: template.name }))
            ]}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Select
              label="Folder"
              value={folderId}
              onChange={(e) => onFolderChange(e.target.value)}
              options={[
                { value: "", label: "No folder" },
                ...folders.map((folder) => ({ value: folder.id, label: folder.name }))
              ]}
            />
            {!folderCreating ? (
              <button
                type="button"
                onClick={() => setFolderCreating(true)}
                className="inline-flex w-fit items-center gap-1 text-xs text-iris-text-dim transition-colors hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                Create folder
              </button>
            ) : (
              <div className="flex items-center gap-1.5">
                <Input
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleCreateFolder();
                    }
                    if (e.key === "Escape") setFolderCreating(false);
                  }}
                  placeholder="Folder name"
                  autoFocus
                />
                <Button size="sm" onClick={handleCreateFolder} disabled={folderSaving || !newFolderName.trim()}>
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>

          <Textarea
            label={`Description (${note.length}/${PROFILE_NOTE_MAX})`}
            value={note}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="Optional description"
            rows={2}
            maxLength={PROFILE_NOTE_MAX}
          />
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-iris-text-dim">Network</h3>
        <ProxySelector proxies={proxies} value={proxyId} onChange={onProxyChange} onCreated={onProxyCreated} />
        <TagSelector
          tags={tags}
          selectedIds={selectedTagIds}
          pinnedTagId={pinnedTagId}
          onChange={onTagIdsChange}
          onPinChange={onPinTagChange}
          onCreate={onCreateTag}
        />
      </section>

      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-iris-text-dim">Startup & bookmarks</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Textarea
              label="Start pages"
              value={startUrls}
              onChange={(e) => onStartUrlsChange(e.target.value)}
              placeholder={"https://example.com\nhttps://mail.example.com"}
              rows={5}
              className="font-mono text-xs"
              error={startCount > 20 ? "Maximum 20 start pages." : undefined}
            />
            <span className="flex items-center gap-1 text-[10px] text-iris-text-muted">
              <Link2 className="h-3 w-3" />
              One URL per line · {startCount}/20
            </span>
          </div>
          <div className="flex flex-col gap-1.5">
            <Textarea
              label="Bookmarks"
              value={bookmarks}
              onChange={(e) => onBookmarksChange(e.target.value)}
              placeholder={"Dashboard::https://app.example.com\nMail::https://mail.example.com"}
              rows={5}
              className="font-mono text-xs"
              error={bookmarkCount > 100 ? "Maximum 100 bookmarks." : undefined}
            />
            <span className="text-[10px] text-iris-text-muted">
              One per line as name::url · {bookmarkCount}/100
            </span>
          </div>
        </div>
      </section>

      <StorageTab value={storage} onChange={onStorageChange} />

      <AdditionalTab
        dns={dns}
        flags={flags}
        disableImagesKb={disableImagesKb}
        localCache={localCache}
        protectApiDelete={protectApiDelete}
        onDnsChange={onDnsChange}
        onFlagsChange={onFlagsChange}
        onDisableImagesChange={onDisableImagesChange}
        onLocalCacheChange={onLocalCacheChange}
        onProtectApiDeleteChange={onProtectApiDeleteChange}
      />
    </div>
  );
}
