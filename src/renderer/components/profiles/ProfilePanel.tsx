import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Cookie,
  Fingerprint as FingerprintIcon,
  History,
  Loader2,
  Puzzle,
  Save,
  Shield,
  User,
  Wallet,
  X
} from "lucide-react";
import { Button, StatusDot } from "../ui";
import { cn } from "../../lib/utils";
import type {
  Profile,
  Folder,
  Tag,
  Proxy,
  Fingerprint,
  FingerprintPreset,
  FingerprintMode,
  ConsistencyIssue,
  Template,
  Extension,
  ParsedCookie
} from "../../../shared/ipc";
import { ProfileIconBadge } from "./editor/IconPicker";
import { GeneralTab } from "./editor/GeneralTab";
import { FingerprintTab, type FingerprintDraft, createBaseFingerprint } from "./editor/FingerprintTab";
import { CookiesTab } from "./editor/CookiesTab";
import { ExtensionsTab } from "./editor/ExtensionsTab";
import { WalletVaultTab } from "./editor/WalletVaultTab";
import { SecurityTab } from "./editor/SecurityTab";
import { DEFAULT_STORAGE, type StorageSettings } from "./editor/StorageTab";
import { ProfileHistory } from "./ProfileHistory";
import type { StagedBrowserData } from "../../../shared/browserData";
import {
  PROFILE_NAME_MAX,
  clampText,
  clampProfileName,
  clampProfileNote
} from "../../../shared/limits";

export interface ProfileSavePayload {
  name: string;
  note?: string;
  folder_id?: string;
  tag_ids: string[];
  proxy_id?: string;
  start_url?: string;
  fingerprint_mode: FingerprintMode;
  fingerprint_preset_id?: string;
  fingerprint_json?: string;
  icon?: string;
  start_urls_json?: string;
  bookmarks_json?: string;
  storage_json?: string;
  dns?: string;
  flags?: string;
  disable_images_kb?: number;
  local_cache?: 0 | 1;
  protect_api_delete?: 0 | 1;
  password_hash?: string;
  password_protected?: 0 | 1;
  template_id?: string;
  pinned_tag_id?: string;
  extensions_json?: string;
  /** Cookies staged while creating a profile; imported right after it is saved. */
  staged_cookies?: ParsedCookie[];
  /** Harvest zip profile staged while creating a profile. */
  staged_browser_data?: StagedBrowserData;
}

export interface ProfilePanelProps {
  isOpen: boolean;
  onClose: () => void;
  profile?: Profile;
  folders: Folder[];
  tags: Tag[];
  proxies: Proxy[];
  onSave: (data: ProfileSavePayload) => void;
  consistencyIssues?: ConsistencyIssue[];
}

type PanelTab = "general" | "fingerprint" | "cookies" | "extensions" | "wallets" | "security" | "history";

interface BookmarkEntry {
  name: string;
  url: string;
}

function parseStringArray(value?: string): string[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function parseBookmarks(value?: string): BookmarkEntry[] {
  if (!value) return [];
  try {
    const parsed = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => {
        if (typeof item === "string") {
          const [name, url] = item.split("::");
          return { name: (name || url || "").trim(), url: (url || name || "").trim() };
        }
        if (item && typeof item === "object") {
          return {
            name: String((item as { name?: string }).name || "").trim(),
            url: String((item as { url?: string }).url || "").trim()
          };
        }
        return null;
      })
      .filter((entry): entry is BookmarkEntry => Boolean(entry && entry.url));
  } catch {
    return [];
  }
}

function parseStorage(value?: string): StorageSettings {
  if (!value) return { ...DEFAULT_STORAGE };
  try {
    const parsed = JSON.parse(value) as Partial<StorageSettings>;
    return { ...DEFAULT_STORAGE, ...parsed };
  } catch {
    return { ...DEFAULT_STORAGE };
  }
}

function storageFromTemplate(value?: string): StorageSettings {
  return parseStorage(value);
}

const TABS: { id: PanelTab; label: string; icon: React.ReactNode }[] = [
  { id: "general", label: "General", icon: <User className="h-4 w-4" /> },
  { id: "fingerprint", label: "Fingerprint", icon: <FingerprintIcon className="h-4 w-4" /> },
  { id: "cookies", label: "Cookies", icon: <Cookie className="h-4 w-4" /> },
  { id: "extensions", label: "Extensions", icon: <Puzzle className="h-4 w-4" /> },
  { id: "wallets", label: "Wallets", icon: <Wallet className="h-4 w-4" /> },
  { id: "security", label: "Security", icon: <Shield className="h-4 w-4" /> },
  { id: "history", label: "History", icon: <History className="h-4 w-4" /> }
];

export function ProfilePanel({
  isOpen,
  onClose,
  profile,
  folders,
  tags,
  proxies,
  onSave,
  consistencyIssues = []
}: ProfilePanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>("general");

  const [icon, setIcon] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [folderId, setFolderId] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [proxyId, setProxyId] = useState("");
  const [selectedTagIds, setSelectedTagIds] = useState<Set<string>>(new Set());
  const [pinnedTagId, setPinnedTagId] = useState("");
  const [startUrls, setStartUrls] = useState("");
  const [bookmarks, setBookmarks] = useState("");
  const [storage, setStorage] = useState<StorageSettings>({ ...DEFAULT_STORAGE });
  const [dns, setDns] = useState("");
  const [flags, setFlags] = useState("");
  const [disableImagesKb, setDisableImagesKb] = useState(0);
  const [localCache, setLocalCache] = useState(true);
  const [protectApiDelete, setProtectApiDelete] = useState(false);
  const [passwordHash, setPasswordHash] = useState("");
  const [passwordProtected, setPasswordProtected] = useState(false);

  const [fp, setFp] = useState<FingerprintDraft>(() => createBaseFingerprint());
  const [fpMode, setFpMode] = useState<FingerprintMode>("random");
  const [fpPresetId, setFpPresetId] = useState("");
  const [fpIssues, setFpIssues] = useState<ConsistencyIssue[]>([]);
  const [generatingFp, setGeneratingFp] = useState(false);

  const [localFolders, setLocalFolders] = useState<Folder[]>(folders);
  const [localTags, setLocalTags] = useState<Tag[]>(tags);
  const [localProxies, setLocalProxies] = useState<Proxy[]>(proxies);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [presets, setPresets] = useState<FingerprintPreset[]>([]);
  const [extensions, setExtensions] = useState<Extension[]>([]);
  const [selectedExtensionIds, setSelectedExtensionIds] = useState<Set<string>>(new Set());
  const [stagedCookies, setStagedCookies] = useState<ParsedCookie[]>([]);
  const [stagedBrowserData, setStagedBrowserData] = useState<StagedBrowserData | null>(null);

  const [nameError, setNameError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  useEffect(() => setLocalFolders(folders), [folders]);
  useEffect(() => setLocalTags(tags), [tags]);
  useEffect(() => setLocalProxies(proxies), [proxies]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    Promise.all([
      window.iris.templates.list().catch(() => [] as Template[]),
      window.iris.fingerprint.getPresets().catch(() => [] as FingerprintPreset[]),
      window.iris.extensions.list().catch(() => [] as Extension[])
    ]).then(([templateList, presetList, extensionList]) => {
      if (cancelled) return;
      setTemplates(templateList);
      setPresets(presetList);
      setExtensions(extensionList);
    });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    setActiveTab("general");
    setNameError(undefined);
    setFpIssues([]);
    setStagedCookies([]);
    setStagedBrowserData(null);

    if (!profile) {
      setIcon("");
      setName("");
      setNote("");
      setFolderId("");
      setTemplateId("");
      setProxyId("");
      setSelectedTagIds(new Set());
      setPinnedTagId("");
      setStartUrls("");
      setBookmarks("");
      setStorage({ ...DEFAULT_STORAGE });
      setDns("");
      setFlags("");
      setDisableImagesKb(0);
      setLocalCache(true);
      setProtectApiDelete(false);
      setPasswordHash("");
      setPasswordProtected(false);
      setSelectedExtensionIds(new Set());
      setFpMode("random");
      setFpPresetId("");
      setFp(createBaseFingerprint());

      (async () => {
        try {
          const generated = (await window.iris.fingerprint.generate("random")) as FingerprintDraft;
          if (!cancelled) setFp(generated);
        } catch {
          /* keep base fingerprint */
        }
      })();
      return () => {
        cancelled = true;
      };
    }

    setIcon(profile.icon || "");
    setName(profile.name);
    setNote(profile.note || "");
    setFolderId(profile.folder_id || "");
    setTemplateId(profile.template_id || "");
    setProxyId(profile.proxy_id || "");
    setPinnedTagId(profile.pinned_tag_id || "");
    setStorage(parseStorage(profile.storage_json));
    setDns(profile.dns || "");
    setFlags(profile.flags || "");
    setDisableImagesKb(profile.disable_images_kb ?? 0);
    setLocalCache(profile.local_cache !== 0);
    setProtectApiDelete(profile.protect_api_delete === 1);
    setPasswordHash(profile.password_hash || "");
    setPasswordProtected(profile.password_protected === 1);

    const urls = parseStringArray(profile.start_urls_json);
    setStartUrls((urls.length ? urls : profile.start_url ? [profile.start_url] : []).join("\n"));
    const bookmarkEntries = parseBookmarks(profile.bookmarks_json);
    setBookmarks(bookmarkEntries.map((entry) => `${entry.name}::${entry.url}`).join("\n"));

    window.iris.profiles
      .getTags(profile.id)
      .then((profileTags) => {
        if (!cancelled) setSelectedTagIds(new Set(profileTags.map((tag) => tag.id)));
      })
      .catch(() => {
        if (!cancelled) setSelectedTagIds(new Set());
      });

    const extensionsJson = parseStringArray(profile.extensions_json);
    window.iris.extensions
      .assignmentsForProfile(profile.id)
      .then((assignments) => {
        if (cancelled) return;
        const ids = assignments.filter((item) => item.enabled !== 0).map((item) => item.extension_id);
        setSelectedExtensionIds(new Set(ids.length ? ids : extensionsJson));
      })
      .catch(() => {
        if (!cancelled) setSelectedExtensionIds(new Set(extensionsJson));
      });

    setFpMode((profile.fingerprint_mode as FingerprintMode) || "preset");
    setFpPresetId(profile.fingerprint_preset_id || "");

    (async () => {
      let draft: FingerprintDraft | null = null;
      if (profile.fingerprint_json) {
        try {
          draft = JSON.parse(profile.fingerprint_json) as FingerprintDraft;
        } catch {
          draft = null;
        }
      }
      if (!draft) {
        const mode = (profile.fingerprint_mode as FingerprintMode) || "preset";
        try {
          draft = (await window.iris.fingerprint.generate(
            mode,
            profile.fingerprint_preset_id || undefined
          )) as FingerprintDraft;
        } catch {
          draft = createBaseFingerprint();
        }
      }
      if (cancelled) return;
      setFp(draft);
      try {
        const issues = await window.iris.fingerprint.validate(draft as Fingerprint);
        if (!cancelled) setFpIssues(issues);
      } catch {
        /* ignore validation failures on load */
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [profile, isOpen]);

  const handlePresetChange = async (id: string) => {
    setFpPresetId(id);
    if (!id) return;
    setGeneratingFp(true);
    try {
      const generated = (await window.iris.fingerprint.generate("preset", id)) as FingerprintDraft;
      setFp(generated);
      const issues = await window.iris.fingerprint.validate(generated as Fingerprint);
      setFpIssues(issues);
    } catch {
      /* keep current */
    } finally {
      setGeneratingFp(false);
    }
  };

  const handleTemplateChange = async (id: string) => {
    setTemplateId(id);
    if (!id) return;
    const template = templates.find((item) => item.id === id) || (await window.iris.templates.getById(id));
    if (!template) return;

    if (template.icon !== undefined) setIcon(template.icon || "");
    if (template.note !== undefined) setNote(template.note || "");
    if (template.folder_id !== undefined) setFolderId(template.folder_id || "");
    if (template.proxy_id !== undefined) setProxyId(template.proxy_id || "");
    if (template.start_urls_json !== undefined) {
      setStartUrls(parseStringArray(template.start_urls_json).join("\n"));
    }
    if (template.bookmarks_json !== undefined) {
      setBookmarks(parseBookmarks(template.bookmarks_json).map((entry) => `${entry.name}::${entry.url}`).join("\n"));
    }
    if (template.storage_json !== undefined) setStorage(storageFromTemplate(template.storage_json));
    if (template.dns !== undefined) setDns(template.dns || "");
    if (template.flags !== undefined) setFlags(template.flags || "");
    if (template.disable_images_kb !== undefined) setDisableImagesKb(template.disable_images_kb ?? 0);
    if (template.local_cache !== undefined) setLocalCache(template.local_cache !== 0);
    if (template.protect_api_delete !== undefined) setProtectApiDelete(template.protect_api_delete === 1);
    if (template.password_hash !== undefined) {
      setPasswordHash(template.password_hash || "");
      setPasswordProtected(Boolean(template.password_hash));
    }
    if (template.tag_ids_json !== undefined) {
      setSelectedTagIds(new Set(parseStringArray(template.tag_ids_json)));
    }
    if (template.extensions_json !== undefined) {
      setSelectedExtensionIds(new Set(parseStringArray(template.extensions_json)));
    }

    if (template.fingerprint_mode) {
      setFpMode(template.fingerprint_mode);
    }
    if (template.fingerprint_preset_id !== undefined) {
      setFpPresetId(template.fingerprint_preset_id || "");
    }
    if (template.fingerprint_json) {
      try {
        setFp(JSON.parse(template.fingerprint_json) as FingerprintDraft);
      } catch {
        /* ignore malformed template fingerprint */
      }
    } else if (template.fingerprint_mode === "preset" && template.fingerprint_preset_id) {
      try {
        const generated = (await window.iris.fingerprint.generate(
          "preset",
          template.fingerprint_preset_id
        )) as FingerprintDraft;
        setFp(generated);
      } catch {
        /* ignore */
      }
    } else if (template.fingerprint_mode === "random") {
      try {
        const generated = (await window.iris.fingerprint.generate("random")) as FingerprintDraft;
        setFp(generated);
      } catch {
        /* ignore */
      }
    }
  };

  const handleCreateFolder = async (folderName: string): Promise<Folder | null> => {
    try {
      const folder = await window.iris.folders.create({ name: folderName });
      setLocalFolders((prev) => [...prev, folder]);
      return folder;
    } catch (err) {
      alert(`Failed to create folder: ${(err as Error).message}`);
      return null;
    }
  };

  const handleCreateTag = async (tagName: string, color: string): Promise<Tag | null> => {
    try {
      const tag = await window.iris.tags.create({ name: tagName, color });
      setLocalTags((prev) => [...prev, tag]);
      return tag;
    } catch (err) {
      alert(`Failed to create tag: ${(err as Error).message}`);
      return null;
    }
  };

  const handleProxyCreated = (proxy: Proxy) => {
    setLocalProxies((prev) => (prev.some((item) => item.id === proxy.id) ? prev : [...prev, proxy]));
  };

  const parsedStartUrls = useMemo(
    () =>
      startUrls
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    [startUrls]
  );

  const parsedBookmarks = useMemo<BookmarkEntry[]>(() => {
    return bookmarks
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const separator = line.indexOf("::");
        if (separator === -1) return { name: line, url: line };
        return { name: line.slice(0, separator).trim(), url: line.slice(separator + 2).trim() };
      })
      .filter((entry) => entry.url);
  }, [bookmarks]);

  const handleSave = async () => {
    if (!name.trim()) {
      setNameError("Profile name is required.");
      setActiveTab("general");
      return;
    }
    if (Array.from(name.trim()).length > PROFILE_NAME_MAX) {
      setNameError(`Profile name must be ${PROFILE_NAME_MAX} characters or fewer.`);
      setActiveTab("general");
      return;
    }
    setNameError(undefined);

    const limitedStartUrls = parsedStartUrls.slice(0, 20);
    const limitedBookmarks = parsedBookmarks.slice(0, 100);

    setSaving(true);
    try {
      try {
        const issues = await window.iris.fingerprint.validate(fp as Fingerprint);
        setFpIssues(issues);
        if (issues.some((issue) => issue.severity === "error")) {
          setActiveTab("fingerprint");
          setSaving(false);
          return;
        }
      } catch {
        /* validation is best-effort */
      }

      try {
        const idForAssignments = profile?.id;
        if (idForAssignments) {
          await window.iris.extensions.setAssignments(idForAssignments, Array.from(selectedExtensionIds));
        }
      } catch {
        /* assignment persistence is best-effort */
      }

      const effectiveMode: FingerprintMode = fpMode === "preset" && !fpPresetId ? "manual" : fpMode;

      const payload: ProfileSavePayload = {
        name: clampProfileName(name),
        note: (clampProfileNote(note) as string) || undefined,
        folder_id: folderId || undefined,
        tag_ids: Array.from(selectedTagIds),
        proxy_id: proxyId || undefined,
        start_url: limitedStartUrls[0] || undefined,
        fingerprint_mode: effectiveMode,
        fingerprint_preset_id: effectiveMode === "preset" ? fpPresetId : undefined,
        fingerprint_json: JSON.stringify(fp),
        icon: icon || undefined,
        start_urls_json: JSON.stringify(limitedStartUrls),
        bookmarks_json: JSON.stringify(limitedBookmarks),
        storage_json: JSON.stringify(storage),
        dns: dns || undefined,
        flags: flags || undefined,
        disable_images_kb: Math.min(10240, Math.max(0, disableImagesKb || 0)),
        local_cache: localCache ? 1 : 0,
        protect_api_delete: protectApiDelete ? 1 : 0,
        password_hash: passwordHash || undefined,
        password_protected: passwordProtected ? 1 : 0,
        template_id: templateId || undefined,
        pinned_tag_id: pinnedTagId || undefined,
        extensions_json: JSON.stringify(Array.from(selectedExtensionIds)),
        staged_cookies: !profile && stagedCookies.length ? stagedCookies : undefined,
        staged_browser_data: !profile && stagedBrowserData ? stagedBrowserData : undefined
      };

      await Promise.resolve(onSave(payload));
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  const rawDisplayName = name.trim() || profile?.name || "New profile";
  const displayName = clampText(rawDisplayName, PROFILE_NAME_MAX);

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="absolute inset-0 bg-black/45 backdrop-blur-sm" onClick={onClose} />

      <aside className="iris-slide-in relative flex h-full w-full max-w-[1000px] flex-col border-l border-iris-border bg-iris-bg-base shadow-pop">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-iris-border px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-3">
            <ProfileIconBadge icon={icon} size="lg" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate text-base font-semibold text-iris-text">{displayName}</h2>
                {profile && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-iris-border bg-iris-bg-raised px-2 py-0.5 text-[10px] uppercase tracking-wide text-iris-text-dim">
                    <StatusDot
                      tone={
                        profile.status === "active"
                          ? "success"
                          : profile.status === "error"
                          ? "danger"
                          : profile.status === "draft"
                          ? "warn"
                          : "idle"
                      }
                    />
                    {profile.status}
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-iris-text-dim">
                {profile ? "Full profile settings" : "Configure a new browser identity"}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving || !name.trim()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save
            </Button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close panel"
              title="Close"
              className="grid h-8 w-8 place-items-center rounded-md text-iris-text-dim transition-colors hover:bg-iris-bg-hover hover:text-iris-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {consistencyIssues.length > 0 && (
          <div className="shrink-0 border-b border-iris-danger/40 bg-iris-danger-soft px-5 py-2.5">
            <div className="flex items-center gap-2 text-iris-danger">
              <AlertCircle className="h-4 w-4" />
              <span className="text-sm font-medium">Validation errors</span>
            </div>
            <div className="mt-1 space-y-0.5 text-xs text-iris-text-dim">
              {consistencyIssues.map((issue, index) => (
                <div key={index}>• {issue.message}</div>
              ))}
            </div>
          </div>
        )}

        <div className="flex min-h-0 flex-1">
          <nav className="flex w-44 shrink-0 flex-col gap-0.5 border-r border-iris-border bg-iris-bg-subtle px-2 py-3">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                aria-current={activeTab === tab.id}
                className={cn(
                  "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold",
                  activeTab === tab.id
                    ? "bg-iris-accent-soft text-iris-text shadow-sm"
                    : "text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text"
                )}
              >
                <span className={activeTab === tab.id ? "text-iris-gold" : "text-iris-text-muted"}>{tab.icon}</span>
                {tab.label}
                {tab.id === "fingerprint" && fpIssues.some((issue) => issue.severity === "error") && (
                  <span className="ml-auto h-1.5 w-1.5 rounded-full bg-iris-danger" />
                )}
              </button>
            ))}
          </nav>

          <div className="iris-scroll min-w-0 flex-1 overflow-y-auto px-5 py-5">
            {activeTab === "general" && (
              <GeneralTab
                icon={icon}
                onIconChange={setIcon}
                name={name}
                onNameChange={(value) => {
                  setName(value);
                  if (nameError) setNameError(undefined);
                }}
                nameError={nameError}
                note={note}
                onNoteChange={setNote}
                templates={templates}
                templateId={templateId}
                onTemplateChange={handleTemplateChange}
                folders={localFolders}
                folderId={folderId}
                onFolderChange={setFolderId}
                onCreateFolder={handleCreateFolder}
                proxies={localProxies}
                proxyId={proxyId}
                onProxyChange={setProxyId}
                onProxyCreated={handleProxyCreated}
                tags={localTags}
                selectedTagIds={selectedTagIds}
                pinnedTagId={pinnedTagId}
                onTagIdsChange={setSelectedTagIds}
                onPinTagChange={setPinnedTagId}
                onCreateTag={handleCreateTag}
                startUrls={startUrls}
                onStartUrlsChange={setStartUrls}
                bookmarks={bookmarks}
                onBookmarksChange={setBookmarks}
                storage={storage}
                onStorageChange={setStorage}
                dns={dns}
                flags={flags}
                disableImagesKb={disableImagesKb}
                localCache={localCache}
                protectApiDelete={protectApiDelete}
                onDnsChange={setDns}
                onFlagsChange={setFlags}
                onDisableImagesChange={setDisableImagesKb}
                onLocalCacheChange={setLocalCache}
                onProtectApiDeleteChange={setProtectApiDelete}
              />
            )}

            {activeTab === "fingerprint" && (
              <div className="space-y-3">
                {generatingFp && (
                  <div className="flex items-center gap-2 text-xs text-iris-text-dim">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Generating fingerprint...
                  </div>
                )}
                <FingerprintTab
                  fp={fp}
                  onChange={setFp}
                  mode={fpMode}
                  onModeChange={setFpMode}
                  presets={presets}
                  presetId={fpPresetId}
                  onPresetChange={handlePresetChange}
                  issues={fpIssues}
                />
              </div>
            )}

            {activeTab === "cookies" && (
              <CookiesTab
                profileId={profile?.id}
                stagedCookies={stagedCookies}
                onStagedCookiesChange={setStagedCookies}
                stagedBrowserData={stagedBrowserData}
                onStagedBrowserDataChange={setStagedBrowserData}
              />
            )}

            {activeTab === "extensions" && (
              <ExtensionsTab
                extensions={extensions}
                selectedIds={selectedExtensionIds}
                onChange={setSelectedExtensionIds}
                profileId={profile?.id}
              />
            )}

            {activeTab === "wallets" && <WalletVaultTab profileId={profile?.id} />}

            {activeTab === "security" && (
              <SecurityTab
                passwordProtected={passwordProtected}
                passwordHash={passwordHash}
                onChange={(hash, protectedFlag) => {
                  setPasswordHash(hash);
                  setPasswordProtected(protectedFlag);
                }}
              />
            )}

            {activeTab === "history" && <ProfileHistory profileId={profile?.id} />}
          </div>
        </div>

        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-iris-border bg-iris-bg-base px-5 py-3">
          <span className="text-[11px] text-iris-text-muted">
            {profile ? `ID ${profile.id.slice(0, 8)}` : "Unsaved profile"}
          </span>
          <div className="flex items-center gap-2">
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving || !name.trim()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save profile
            </Button>
          </div>
        </div>
      </aside>
    </div>
  );
}
