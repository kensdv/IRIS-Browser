import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Boxes,
  CheckCircle,
  ChevronLeft,
  Cookie,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Download,
  FileText,
  Globe,
  Monitor,
  MoreHorizontal,
  Plus,
  Search,
  Trash2,
  XCircle
} from "lucide-react";
import {
  Badge,
  Button,
  EmptyState,
  IconButton,
  Input,
  Menu,
  MenuItem,
  MenuSeparator,
  Select,
  StatusDot,
  Table
} from "../components/ui";
import { ProfilePanel } from "../components/profiles/ProfilePanel";
import { hashPassword } from "../components/templates/TemplateEditor";
import { CookieRobotDialog } from "../components/cookies/CookieRobotDialog";
import { EgressMismatchDialog } from "../components/profiles/EgressMismatchDialog";
import { ShareProfileDialog } from "../components/profiles/ShareProfileDialog";
import { ProfileLaunchOverlay, type LaunchFlowState } from "../components/profiles/ProfileLaunchOverlay";
import {
  DEFAULT_COLUMNS,
  OPTIONAL_COLUMNS,
  ProfileTable,
  type ColumnKey,
  type ProfileWithTags,
  type TaskCounts
} from "../components/profiles/ProfileTable";
import {
  FolderTabs,
  ProfileFilters,
  type PasswordFilter,
  type ProxyFilter,
  type SortKey,
  type StatusFilter,
  type TaskFilter
} from "../components/profiles/ProfileFilters";
import { QuickProfileMenu, OS_OPTIONS, type QuickOs } from "../components/profiles/QuickProfileMenu";
import { COUNTRY_OPTIONS, findCountry } from "../../shared/geo";
import { BulkCreateDialog } from "../components/profiles/BulkCreateDialog";
import { CookieLogImportDialog } from "../components/profiles/CookieLogImportDialog";
import { BrowserHarvestImportDialog } from "../components/profiles/BrowserHarvestImportDialog";
import { cn } from "../lib/utils";
import type {
  BundleExportOptions,
  BundleImportResult,
  ConsistencyIssue,
  CreateProfile,
  DiscoveredProfile,
  EgressCheckResult,
  EgressLaunchOptions,
  Fingerprint,
  FingerprintGeo,
  FingerprintMode,
  Folder,
  ParsedCookie,
  Profile,
  StagedBrowserData,
  ProfileTask,
  Proxy,
  RunningInstance,
  Tag,
  Template,
  VerifierReport
} from "../../shared/ipc";
import {
  PROFILE_NAME_MAX,
  PROFILE_NOTE_MAX,
  clampText,
  clampProfileName,
  clampProfileNote
} from "../../shared/limits";

const PROFILE_LIMIT = 350;
const PAGE_SIZES = [10, 25, 50, 100];

function parseFingerprint(profile: Profile): Fingerprint | null {
  if (!profile.fingerprint_json) return null;
  try {
    return JSON.parse(profile.fingerprint_json) as Fingerprint;
  } catch {
    return null;
  }
}

function readStoredColumns(): ColumnKey[] {
  try {
    const raw = localStorage.getItem("profiles_columns");
    if (!raw) return DEFAULT_COLUMNS;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return DEFAULT_COLUMNS;
    const valid = parsed.filter(
      (key): key is ColumnKey => typeof key === "string" && OPTIONAL_COLUMNS.some((column) => column.key === key)
    );
    return valid;
  } catch {
    return DEFAULT_COLUMNS;
  }
}

function readStoredSort(): SortKey {
  const raw = localStorage.getItem("profiles_sort");
  const allowed: SortKey[] = ["newest", "oldest", "name_asc", "name_desc", "last_launched", "status"];
  return allowed.includes(raw as SortKey) ? (raw as SortKey) : "newest";
}

function readStoredPageSize(): number {
  const value = Number(localStorage.getItem("profiles_pageSize"));
  return PAGE_SIZES.includes(value) ? value : 25;
}

function sortProfiles(list: ProfileWithTags[], sort: SortKey, instances: Map<string, RunningInstance>) {
  const next = [...list];
  next.sort((a, b) => {
    switch (sort) {
      case "oldest":
        return a.created_at - b.created_at;
      case "name_asc":
        return a.name.localeCompare(b.name);
      case "name_desc":
        return b.name.localeCompare(a.name);
      case "last_launched":
        return (b.last_launched_at || 0) - (a.last_launched_at || 0);
      case "status": {
        const rank = (profile: Profile) => {
          const instance = instances.get(profile.id);
          if (instance && instance.status !== "crashed") return 0;
          if (profile.status === "error" || instance?.status === "crashed") return 1;
          if (profile.status === "draft") return 3;
          return 2;
        };
        return rank(a) - rank(b) || a.name.localeCompare(b.name);
      }
      default:
        return b.created_at - a.created_at;
    }
  });
  return next;
}

export function Profiles() {
  const [profiles, setProfiles] = useState<ProfileWithTags[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [proxies, setProxies] = useState<Proxy[]>([]);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [instances, setInstances] = useState<Map<string, RunningInstance>>(new Map());
  const [taskCounts, setTaskCounts] = useState<Record<string, TaskCounts>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isLoading, setIsLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [selectedFolderId, setSelectedFolderId] = useState("all");
  const [selectedTagIds, setSelectedTagIds] = useState<Set<string>>(new Set());
  const [noTags, setNoTags] = useState(false);
  const [proxyFilter, setProxyFilter] = useState<ProxyFilter>("all");
  const [passwordFilter, setPasswordFilter] = useState<PasswordFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [taskFilter, setTaskFilter] = useState<TaskFilter>("all");
  const [sortKey, setSortKey] = useState<SortKey>(readStoredSort);
  const [columns, setColumns] = useState<ColumnKey[]>(readStoredColumns);
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState<number>(readStoredPageSize);
  const [draggedProfileId, setDraggedProfileId] = useState<string | null>(null);

  const [panelOpen, setPanelOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<Profile | undefined>();
  const [consistencyIssues, setConsistencyIssues] = useState<ConsistencyIssue[]>([]);
  const [egressPrompt, setEgressPrompt] = useState<{
    profile: ProfileWithTags;
    egress: EgressCheckResult;
  } | null>(null);
  const [egressBusy, setEgressBusy] = useState(false);
  const [verifyingProfileId, setVerifyingProfileId] = useState<string | null>(null);
  const [verifierReport, setVerifierReport] = useState<VerifierReport | null>(null);
  const [quickCreating, setQuickCreating] = useState(false);
  const [quickDialog, setQuickDialog] = useState<{ os: QuickOs; template?: Template } | null>(null);
  const [quickCountry, setQuickCountry] = useState("US");
  const [quickTimezone, setQuickTimezone] = useState("America/New_York");
  const [bulkCreateOpen, setBulkCreateOpen] = useState(false);
  const [cookieLogOpen, setCookieLogOpen] = useState(false);
  const [harvestImportOpen, setHarvestImportOpen] = useState(false);

  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportingProfileId, setExportingProfileId] = useState<string | null>(null);
  const [exportOptions, setExportOptions] = useState<BundleExportOptions>({
    includeCookies: true,
    includeProxyCredentials: false,
    passphrase: ""
  });
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importResult, setImportResult] = useState<BundleImportResult | null>(null);
  const [importPassphrase, setImportPassphrase] = useState("");
  const [importing, setImporting] = useState(false);

  const [irisportModalOpen, setIrisportModalOpen] = useState(false);
  const [irisportResult, setIrisportResult] = useState<any>(null);
  const [irisportPassphrase, setIrisportPassphrase] = useState("");
  const [irisportImporting, setIrisportImporting] = useState(false);
  const [egressMode, setEgressMode] = useState<"proxy" | "vpn" | "direct">("proxy");
  const [expectedGeo, setExpectedGeo] = useState<any>(null);

  const [discoveryModalOpen, setDiscoveryModalOpen] = useState(false);
  const [discoveredProfiles, setDiscoveredProfiles] = useState<DiscoveredProfile[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [selectedDiscoveredProfiles, setSelectedDiscoveredProfiles] = useState<Set<string>>(new Set());
  const [discoverySearch, setDiscoverySearch] = useState("");
  const [discoveryBrowserFilter, setDiscoveryBrowserFilter] = useState<string>("all");
  const [importingProfiles, setImportingProfiles] = useState<Set<string>>(new Set());

  const [historyProfile, setHistoryProfile] = useState<ProfileWithTags | null>(null);
  const [historyLogs, setHistoryLogs] = useState<{ id: number; ts: number; action: string; detail?: string }[]>([]);
  const [tasksProfile, setTasksProfile] = useState<ProfileWithTags | null>(null);
  const [profileTasks, setProfileTasks] = useState<ProfileTask[]>([]);
  const [bulkDialog, setBulkDialog] = useState<"proxy" | "tags" | null>(null);
  const [bulkProxyId, setBulkProxyId] = useState("");
  const [bulkTagId, setBulkTagId] = useState("");
  const [robotProfileId, setRobotProfileId] = useState<string | null>(null);
  const [quickEditProfile, setQuickEditProfile] = useState<ProfileWithTags | null>(null);
  const [quickEditName, setQuickEditName] = useState("");
  const [quickEditNote, setQuickEditNote] = useState("");
  const [launchFlow, setLaunchFlow] = useState<LaunchFlowState | null>(null);
  const [shareProfile, setShareProfile] = useState<ProfileWithTags | null>(null);

  const timezoneOptions = useMemo(() => {
    try {
      const zones = (Intl as any).supportedValuesOf?.("timeZone");
      if (Array.isArray(zones) && zones.length > 0) return zones as string[];
    } catch {
      /* fall through to a small list */
    }
    return ["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Europe/London", "Europe/Paris", "Asia/Tokyo", "Asia/Shanghai", "Australia/Sydney"];
  }, []);

  const importCookiesInputRef = useRef<HTMLInputElement>(null);
  const importCookiesTargetRef = useRef<string | null>(null);

  /* ---------------------------------------------------------------------- */
  /* Data loading                                                           */
  /* ---------------------------------------------------------------------- */

  const loadAll = useCallback(async (showSpinner = true) => {
    if (showSpinner) setIsLoading(true);
    try {
      const [allProfiles, folderList, tagList, proxyList, templateList, running, counts] = await Promise.all([
        window.iris.profiles.list(false),
        window.iris.folders.list(),
        window.iris.tags.list(),
        window.iris.proxies.list(),
        window.iris.templates.list(),
        window.iris.browser.getAllInstances(),
        window.iris.profiles.getTaskCounts()
      ]);
      const withTags: ProfileWithTags[] = await Promise.all(
        allProfiles.map(async (profile) => ({
          ...profile,
          profileTags: await window.iris.profiles.getTags(profile.id)
        }))
      );
      setProfiles(withTags);
      setFolders(folderList);
      setTags(tagList);
      setProxies(proxyList);
      setTemplates(templateList);
      // Older builds deleted proxy rows without clearing profiles.proxy_id.
      // Treat a missing proxy as no proxy so the filter and launch stay in sync.
      const proxyIds = new Set(proxyList.map((proxy) => proxy.id));
      const cleanProfiles = withTags.map((profile) =>
        profile.proxy_id && !proxyIds.has(profile.proxy_id) ? { ...profile, proxy_id: null } : profile
      );
      setProfiles(cleanProfiles);
      setInstances(new Map(running.map((instance) => [instance.profileId, instance])));
      setTaskCounts(counts);
    } catch (error) {
      console.error("Failed to load profiles", error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const reload = useCallback(async () => {
    await loadAll(false);
    window.dispatchEvent(new CustomEvent("iris:data-changed"));
  }, [loadAll]);

  useEffect(() => {
    loadAll(true);
  }, [loadAll]);

  useEffect(() => {
    localStorage.setItem("profiles_columns", JSON.stringify(columns));
  }, [columns]);

  useEffect(() => {
    localStorage.setItem("profiles_sort", sortKey);
  }, [sortKey]);

  useEffect(() => {
    localStorage.setItem("profiles_pageSize", String(pageSize));
  }, [pageSize]);

  useEffect(() => {
    const unsubscribe = window.iris.browser.onStatus((event) => {
      setInstances((prev) => {
        const next = new Map(prev);
        if (event.status === "stopped") {
          next.delete(event.profileId);
        } else {
          next.set(event.profileId, {
            profileId: event.profileId,
            pid: event.pid || 0,
            port: event.port || 0,
            startedAt: Date.now(),
            status: event.status
          });
        }
        return next;
      });
    });
    return unsubscribe;
  }, []);

  /* ---------------------------------------------------------------------- */
  /* Derived data                                                           */
  /* ---------------------------------------------------------------------- */

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    const list = profiles.filter((profile) => {
      if (query) {
        const haystack = [profile.name, profile.id, profile.note || "", ...profile.profileTags.map((tag) => tag.name)]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      if (selectedFolderId === "ungrouped" && profile.folder_id) return false;
      if (selectedFolderId !== "all" && selectedFolderId !== "ungrouped" && profile.folder_id !== selectedFolderId) {
        return false;
      }
      if (noTags && profile.profileTags.length > 0) return false;
      if (selectedTagIds.size > 0) {
        const ids = new Set(profile.profileTags.map((tag) => tag.id));
        for (const tagId of selectedTagIds) {
          if (!ids.has(tagId)) return false;
        }
      }
      if (proxyFilter === "none" && profile.proxy_id) return false;
      if (proxyFilter !== "all" && proxyFilter !== "none" && profile.proxy_id !== proxyFilter) return false;
      if (passwordFilter === "set" && profile.password_protected !== 1) return false;
      if (passwordFilter === "not_set" && profile.password_protected === 1) return false;
      const instance = instances.get(profile.id);
      const online = Boolean(instance) && instance!.status !== "crashed";
      if (statusFilter === "running" && !online) return false;
      if (statusFilter === "not_running" && online) return false;
      if (statusFilter === "error" && profile.status !== "error" && instance?.status !== "crashed") {
        return false;
      }
      if (taskFilter !== "all") {
        const counts = taskCounts[profile.id] || { upcoming: 0, triggered: 0, resolved: 0 };
        const total = counts.upcoming + counts.triggered + counts.resolved;
        if (taskFilter === "upcoming" && counts.upcoming === 0) return false;
        if (taskFilter === "triggered" && counts.triggered === 0) return false;
        if (taskFilter === "resolved" && counts.resolved === 0) return false;
        if (taskFilter === "not_set" && total > 0) return false;
      }
      return true;
    });
    return sortProfiles(list, sortKey, instances);
  }, [
    profiles,
    search,
    selectedFolderId,
    selectedTagIds,
    noTags,
    proxyFilter,
    passwordFilter,
    statusFilter,
    taskFilter,
    taskCounts,
    sortKey,
    instances
  ]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount - 1);
  const pageItems = filtered.slice(safePage * pageSize, safePage * pageSize + pageSize);
  const rangeStart = filtered.length === 0 ? 0 : safePage * pageSize + 1;
  const rangeEnd = Math.min(filtered.length, safePage * pageSize + pageSize);
  const runningCount = Array.from(instances.values()).filter(
    (instance) => instance.status === "running" || instance.status === "starting"
  ).length;
  const activeFilterCount =
    (proxyFilter !== "all" ? 1 : 0) +
    (passwordFilter !== "all" ? 1 : 0) +
    (statusFilter !== "all" ? 1 : 0) +
    (taskFilter !== "all" ? 1 : 0) +
    (selectedTagIds.size > 0 ? 1 : 0) +
    (noTags ? 1 : 0);

  useEffect(() => {
    setPage(0);
  }, [search, selectedFolderId, selectedTagIds, noTags, proxyFilter, passwordFilter, statusFilter, taskFilter, sortKey, pageSize]);

  /* ---------------------------------------------------------------------- */
  /* Profile actions                                                        */
  /* ---------------------------------------------------------------------- */

  const nextName = (prefix: string) => {
    const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} (\\d+)$`);
    let highest = 0;
    for (const profile of profiles) {
      const match = pattern.exec(profile.name);
      if (match) highest = Math.max(highest, Number(match[1]));
    }
    const suffix = ` ${highest + 1}`;
    return `${clampText(prefix, Math.max(1, PROFILE_NAME_MAX - suffix.length))}${suffix}`;
  };

  const handleCreate = () => {
    setEditingProfile(undefined);
    setPanelOpen(true);
  };

  const handleEdit = (profile: Profile) => {
    setEditingProfile(profile);
    setPanelOpen(true);
  };

  const handleSave = async (data: {
    name: string;
    note?: string;
    folder_id?: string;
    tag_ids: string[];
    proxy_id?: string;
    start_url?: string;
    fingerprint_mode: FingerprintMode;
    fingerprint_preset_id?: string;
    fingerprint_json?: string;
    staged_cookies?: ParsedCookie[];
    staged_browser_data?: StagedBrowserData;
    extensions_json?: string;
  }) => {
    const { staged_cookies: stagedCookies, staged_browser_data: stagedBrowserData, ...profileData } = data;
    const fingerprint = await window.iris.fingerprint.generate(
      data.fingerprint_mode,
      data.fingerprint_preset_id,
      data.fingerprint_json ? (JSON.parse(data.fingerprint_json) as Fingerprint) : undefined
    );
    const issues = await window.iris.fingerprint.validate(fingerprint);
    const errors = issues.filter((issue) => issue.severity === "error");
    if (errors.length > 0) {
      setConsistencyIssues(issues);
      return;
    }

    let targetId: string;
    if (editingProfile) {
      await window.iris.profiles.update(editingProfile.id, profileData);
      targetId = editingProfile.id;
      const currentTags = await window.iris.profiles.getTags(editingProfile.id);
      const currentTagIds = new Set(currentTags.map((tag) => tag.id));
      const newTagIds = new Set(data.tag_ids);
      for (const tagId of newTagIds) {
        if (!currentTagIds.has(tagId)) await window.iris.profiles.addTag(editingProfile.id, tagId);
      }
      for (const tagId of currentTagIds) {
        if (!newTagIds.has(tagId)) await window.iris.profiles.removeTag(editingProfile.id, tagId);
      }
    } else {
      const created = await window.iris.profiles.create(profileData);
      targetId = created.id;
      for (const tagId of data.tag_ids) await window.iris.profiles.addTag(created.id, tagId);
    }

    // Cookies uploaded during profile creation are imported before the profile
    // is ever launched, so the first browser start already has the session.
    if (stagedCookies && stagedCookies.length > 0) {
      await window.iris.cookies.import(targetId, stagedCookies, "overwrite");
      await window.iris.log.add(targetId, "cookies_imported", `Imported ${stagedCookies.length} cookies on create`);
    }

    // Extension selection made in the panel must also be written to the
    // assignment table (ProcessManager loads from extension_assignments).
    const extensionIds = data.extensions_json ? (JSON.parse(data.extensions_json) as string[]) : [];
    if (Array.isArray(extensionIds) && extensionIds.length > 0) {
      try {
        await window.iris.extensions.setAssignments(targetId, extensionIds);
      } catch {
        // The profile save should not fail if assignments cannot be written.
      }
    }

    // A harvest zip picked during creation is applied before the first launch
    // too, so history/bookmarks/extensions are there when the browser opens.
    if (stagedBrowserData) {
      try {
        const result = await window.iris.browserData.import({
          zipPath: stagedBrowserData.zipPath,
          folder: stagedBrowserData.folder,
          profileId: targetId
        });
        await window.iris.log.add(
          targetId,
          "browser_data_imported",
          `Imported ${result.filesCopied} files, ${result.cookiesAdded} cookies, ${result.extensionsImported} extensions${
            result.wallets && result.wallets.length > 0 ? `, wallets: ${result.wallets.join(", ")}` : ""
          } from ${stagedBrowserData.folder}`
        );
      } catch (error) {
        await window.iris.log.add(
          targetId,
          "browser_data_import_failed",
          `Browser data import failed: ${(error as Error).message}`
        );
      }
    }

    await window.iris.log.add(
      editingProfile?.id || null,
      editingProfile ? "profile_updated" : "profile_created",
      `${editingProfile ? "Updated" : "Created"} profile: ${data.name}`
    );
    setPanelOpen(false);
    setConsistencyIssues([]);
    await reload();
  };

  const handleQuickCreate = async (osValue: QuickOs, template?: Template, geo?: FingerprintGeo) => {
    setQuickCreating(true);
    try {
      const os = OS_OPTIONS.find((option) => option.value === osValue) || OS_OPTIONS[0];
      // Match the chosen OS to a coherent preset instead of picking a random
      // platform. A "Windows 11" quick profile must not come out as Linux.
      const osPreset: Record<QuickOs, string> = {
        windows: "win11-chrome131",
        mac_intel: "macos-sonoma-chrome131",
        mac_arm: "macos-sonoma-chrome131",
        android: "android14-chrome131"
      };
      const mode = (template?.fingerprint_mode || "preset") as FingerprintMode;
      const presetId = template?.fingerprint_preset_id || osPreset[osValue];
      const manual = template?.fingerprint_json ? (JSON.parse(template.fingerprint_json) as Fingerprint) : undefined;
      const fingerprint = await window.iris.fingerprint.generate(mode, presetId, manual, geo);
      let startUrl: string | undefined;
      if (template?.start_urls_json) {
        try {
          startUrl = (JSON.parse(template.start_urls_json) as string[])[0];
        } catch {
          startUrl = undefined;
        }
      }
      const data: CreateProfile = {
        name: nextName(template?.name || "Profile"),
        note: template?.note,
        folder_id: template?.folder_id,
        proxy_id: template?.proxy_id,
        start_url: startUrl,
        source_os: template?.os || os.sourceOs,
        icon: template?.icon || os.emoji,
        // Store the generated identity so the country/timezone choice survives
        // every later Start. "manual" means "use the fingerprint_json below".
        fingerprint_mode: geo ? "manual" : mode,
        fingerprint_preset_id: geo ? undefined : presetId,
        fingerprint_json: JSON.stringify(fingerprint),
        expected_geo_json: geo
          ? JSON.stringify({ country: geo.country, timezone: geo.timezone, locale: geo.locale })
          : undefined
      };
      const created = await window.iris.profiles.create(data);
      if (template?.tag_ids_json) {
        try {
          const tagIds = JSON.parse(template.tag_ids_json) as string[];
          for (const tagId of tagIds) await window.iris.profiles.addTag(created.id, tagId);
        } catch {
          /* ignore malformed template tags */
        }
      }
      await window.iris.log.add(created.id, "profile_created", `Quick-created profile: ${created.name}`);
      await reload();
    } catch (error) {
      alert(`Quick create failed: ${(error as Error).message}`);
    } finally {
      setQuickCreating(false);
    }
  };

  /**
   * Quick Profile asks where the profile should appear to live before it is
   * generated. Country picks the default timezone and locale; the timezone
   * dropdown can still be changed for multi-zone countries.
   */
  const requestQuickCreate = (os: QuickOs, template?: Template) => {
    const country = COUNTRY_OPTIONS.find((option) => option.code === quickCountry) || COUNTRY_OPTIONS[0];
    setQuickTimezone(country.timezone);
    setQuickDialog({ os, template });
  };

  const confirmQuickCreate = async () => {
    if (!quickDialog) return;
    const country = COUNTRY_OPTIONS.find((option) => option.code === quickCountry) || COUNTRY_OPTIONS[0];
    const dialog = quickDialog;
    setQuickDialog(null);
    await handleQuickCreate(dialog.os, dialog.template, {
      country: country.code,
      timezone: quickTimezone,
      locale: country.locale
    });
  };

  const handleDelete = async (id: string) => {
    const profile = profiles.find((item) => item.id === id);
    if (!confirm(`Move "${profile?.name || "this profile"}" to Trash?`)) return;
    await window.iris.profiles.softDelete(id);
    await window.iris.log.add(id, "profile_deleted", "Profile moved to trash");
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    await reload();
  };

  const launchProfile = async (
    profileId: string,
    options?: EgressLaunchOptions,
    profileOverride?: Profile
  ) => {
    const profile = profileOverride || profiles.find((item) => item.id === profileId);
    if (!profile) return;
    const mode = (profile.fingerprint_mode as FingerprintMode) || "preset";
    const presetId = profile.fingerprint_preset_id || undefined;
    const manual = parseFingerprint(profile) || undefined;
    if (profile.password_protected === 1 && profile.password_hash) {
      const input = window.prompt(`Password for "${profile.name}":`);
      if (input === null) return;
      const digest = await hashPassword(input);
      if (digest !== profile.password_hash) {
        alert("Incorrect profile password.");
        return;
      }
    }
    const fingerprint = await window.iris.fingerprint.generate(mode, presetId, manual);
    const issues = await window.iris.fingerprint.validate(fingerprint);
    if (issues.some((issue) => issue.severity === "error")) {
      setConsistencyIssues(issues);
      return;
    }
    const proxy = profile.proxy_id ? proxies.find((item) => item.id === profile.proxy_id) : undefined;
    setLaunchFlow({ profile: profile as ProfileWithTags, proxy, stage: 0, status: "launching" });
    const timers = [
      window.setTimeout(() => setLaunchFlow((prev) => (prev && prev.status === "launching" ? { ...prev, stage: 1 } : prev)), 420),
      window.setTimeout(() => setLaunchFlow((prev) => (prev && prev.status === "launching" ? { ...prev, stage: 2 } : prev)), 900),
      window.setTimeout(() => setLaunchFlow((prev) => (prev && prev.status === "launching" ? { ...prev, stage: 3 } : prev)), 1400)
    ];
    const clearTimers = () => timers.forEach((timer) => window.clearTimeout(timer));
    try {
      const result = await window.iris.browser.launch(
        profileId,
        mode,
        presetId,
        manual,
        profile.start_url,
        false,
        profile.proxy_id,
        options
      );
      if (result && result.ok === false) {
        clearTimers();
        if (result.code === "EGRESS_MISMATCH") {
          setLaunchFlow(null);
          setEgressPrompt({ profile: profile as ProfileWithTags, egress: result.egress });
        } else {
          setLaunchFlow((prev) =>
            prev
              ? {
                  ...prev,
                  status: "error",
                  message: result.code === "FINGERPRINT_INVALID" ? "Fingerprint validation failed." : "The browser could not be launched."
                }
              : prev
          );
        }
        return;
      }
      clearTimers();
      setLaunchFlow((prev) =>
        prev ? { ...prev, stage: 3, status: "running", port: result?.instance?.port } : prev
      );
      await window.iris.profiles.updateLastLaunched(profileId);
      await window.iris.log.add(profileId, "profile_launched", `Profile launched: ${profile.name}`);
      await reload();
      window.setTimeout(() => {
        setLaunchFlow((prev) =>
          prev && prev.profile.id === profileId && prev.status === "running" ? null : prev
        );
      }, 2400);
    } catch (error) {
      clearTimers();
      setLaunchFlow((prev) =>
        prev ? { ...prev, status: "error", message: (error as Error).message } : prev
      );
    }
  };

  /**
   * Move a profile's expected geography (and spoofed timezone) to match the
   * exit it is actually going to use. Without this, picking a working proxy in
   * another timezone re-triggers the mismatch dialog on every launch.
   */
  const buildLocationUpdate = async (
    profile: Profile,
    geo: {
      country?: string;
      countryCode?: string;
      region?: string;
      city?: string;
      timezone?: string;
      locale?: string;
    }
  ): Promise<Partial<Profile>> => {
    let existingExpected: Record<string, any> = {};
    try {
      if (profile.expected_geo_json) existingExpected = JSON.parse(profile.expected_geo_json);
    } catch {
      existingExpected = {};
    }
    const countryCode = geo.countryCode || existingExpected.countryCode;
    const countryOption = findCountry(countryCode);
    const locale = geo.locale || existingExpected.locale || countryOption?.locale;
    const expected: Record<string, any> = {
      ...(geo.country ? { country: geo.country } : existingExpected.country ? { country: existingExpected.country } : {}),
      ...(countryCode ? { countryCode } : {}),
      ...(geo.region ? { region: geo.region } : {}),
      ...(geo.city ? { city: geo.city } : {}),
      ...(geo.timezone ? { timezone: geo.timezone } : {}),
      ...(locale ? { locale } : {})
    };

    const updates: Partial<Profile> = {
      expected_geo_json: JSON.stringify(expected),
      egress_warning_disabled: 0
    };

    if (geo.timezone) {
      let fingerprint = parseFingerprint(profile);
      const mode = (profile.fingerprint_mode as FingerprintMode) || "preset";
      if (!fingerprint && mode === "preset" && profile.fingerprint_preset_id) {
        try {
          fingerprint = await window.iris.fingerprint.generate(mode, profile.fingerprint_preset_id);
          updates.fingerprint_mode = "manual";
          updates.fingerprint_preset_id = undefined;
        } catch {
          fingerprint = null;
        }
      }
      if (fingerprint) {
        fingerprint.timezone = geo.timezone;
        if (geo.locale) {
          fingerprint.language = geo.locale;
          fingerprint.locale = geo.locale;
          const base = geo.locale.split("-")[0];
          fingerprint.languages = [geo.locale, base].filter(Boolean);
        }
        updates.fingerprint_json = JSON.stringify(fingerprint);
      }
    }

    return updates;
  };

  const handleEgressUseProxy = async (proxy: Proxy) => {
    if (!egressPrompt) return;
    const { profile } = egressPrompt;
    setEgressBusy(true);
    try {
      let effective = proxy;
      // Older saved proxies can be missing geolocation; verify them once so
      // the profile can be matched to the real exit instead of guessing.
      if (!effective.timezone || (!effective.country_code && !effective.country)) {
        try {
          const check = await window.iris.proxies.check(proxy.id);
          if (check.success) {
            effective = {
              ...proxy,
              country: check.country || proxy.country,
              country_code: check.country_code || proxy.country_code,
              city: check.city || proxy.city,
              timezone: check.timezone || proxy.timezone,
              ip: check.ip || proxy.ip
            };
          }
        } catch {
          /* keep the stored proxy fields */
        }
      }

      const locationUpdate = await buildLocationUpdate(profile, {
        country: effective.country,
        countryCode: effective.country_code,
        city: effective.city,
        timezone: effective.timezone
      });
      const updated = await window.iris.profiles.update(profile.id, {
        ...locationUpdate,
        proxy_id: proxy.id,
        egress_mode: "proxy"
      });
      setEgressPrompt(null);
      await reload();
      await launchProfile(
        profile.id,
        {
          proxyId: proxy.id,
          egressMode: "proxy"
        },
        updated || undefined
      );
    } catch (error) {
      alert(`Could not apply proxy: ${(error as Error).message}`);
    } finally {
      setEgressBusy(false);
    }
  };

  const handleEgressContinueDirect = async (dontWarnAgain: boolean) => {
    if (!egressPrompt) return;
    const { profile, egress } = egressPrompt;
    setEgressBusy(true);
    try {
      // Direct exit often differs from the profile's saved location. Match
      // the profile to the actual direct IP so the browser timezone does not
      // contradict the connection and look suspicious.
      const actual = egress.actual;
      const countryOption = findCountry(actual?.countryCode);
      const locationUpdate = await buildLocationUpdate(profile, {
        country: actual?.country,
        countryCode: actual?.countryCode,
        region: actual?.region,
        city: actual?.city,
        timezone: actual?.timezone,
        locale: countryOption?.locale
      });
      const updated = await window.iris.profiles.update(profile.id, {
        ...locationUpdate,
        egress_mode: "direct",
        ...(dontWarnAgain ? { egress_warning_disabled: 1 } : {})
      });
      setEgressPrompt(null);
      await reload();
      await launchProfile(
        profile.id,
        {
          egressMode: "direct",
          proxyId: null,
          skipEgressCheck: true
        },
        updated || undefined
      );
    } catch (error) {
      alert(`Launch failed: ${(error as Error).message}`);
    } finally {
      setEgressBusy(false);
    }
  };

  const handleStop = async (profileId: string) => {
    await window.iris.browser.stop(profileId);
    await window.iris.log.add(profileId, "profile_stopped", "Profile stopped");
    await reload();
  };

  const handleLaunchSelected = async () => {
    for (const id of Array.from(selectedIds)) await launchProfile(id);
  };

  const handleStopSelected = async () => {
    for (const id of Array.from(selectedIds)) {
      if (instances.has(id)) await window.iris.browser.stop(id);
    }
    await reload();
  };

  const handleVerify = async (profileId: string) => {
    const profile = profiles.find((item) => item.id === profileId);
    if (!profile) return;
    setVerifyingProfileId(profileId);
    try {
      const report = await window.iris.fingerprint.verify(
        (profile.fingerprint_mode as FingerprintMode) || "preset",
        profile.fingerprint_preset_id || undefined,
        parseFingerprint(profile) || undefined,
        true
      );
      setVerifierReport(report);
    } catch (error) {
      alert(`Verification failed: ${(error as Error).message}`);
    } finally {
      setVerifyingProfileId(null);
    }
  };

  const handleClone = async (id: string) => {
    const profile = profiles.find((item) => item.id === id);
    const input = prompt(`Clone "${profile?.name || "profile"}" — how many copies?`, "1");
    if (input === null) return;
    const count = Math.max(1, Math.min(100, Number(input) || 1));
    await window.iris.profiles.clone(id, count);
    await window.iris.log.add(id, "profile_cloned", `Cloned ${count} copy/copies`);
    await reload();
  };

  const handleMove = async (id: string, folderId: string | null) => {
    await window.iris.profiles.moveToFolder(id, folderId);
    await window.iris.log.add(id, "profile_moved", `Moved to ${folderId || "Ungrouped"}`);
    await reload();
  };

  const handleHistory = async (id: string) => {
    const profile = profiles.find((item) => item.id === id) || null;
    setHistoryProfile(profile);
    const logs = await window.iris.log.listByProfile(id, 100);
    setHistoryLogs(logs.map((log) => ({ id: log.id, ts: log.ts, action: log.action, detail: log.detail })));
  };

  const handleTasks = async (id: string) => {
    const profile = profiles.find((item) => item.id === id) || null;
    setTasksProfile(profile);
    const list = await window.iris.tasks.list(id);
    setProfileTasks(list);
  };

  const handleCookieRobot = (id: string) => {
    setRobotProfileId(id);
  };

  const handleQuickEdit = (profile: Profile) => {
    setQuickEditProfile(profile as ProfileWithTags);
    setQuickEditName(profile.name);
    setQuickEditNote(profile.note || "");
  };

  const handleQuickEditSave = async () => {
    if (!quickEditProfile || !quickEditName.trim()) return;
    const name = clampProfileName(quickEditName);
    await window.iris.profiles.update(quickEditProfile.id, {
      name,
      note: (clampProfileNote(quickEditNote.trim()) as string) || undefined
    });
    await window.iris.log.add(quickEditProfile.id, "profile_updated", `Quick edit: ${name}`);
    setQuickEditProfile(null);
    await reload();
  };

  const handleImportCookies = (id: string) => {
    importCookiesTargetRef.current = id;
    importCookiesInputRef.current?.click();
  };

  const handleImportCookiesFiles = async (files: FileList | null) => {
    const profileId = importCookiesTargetRef.current;
    if (!profileId || !files || files.length === 0) return;
    let imported = 0;
    for (const file of Array.from(files)) {
      const content = await file.text();
      const parsed = await window.iris.cookies.parseImport(content, file.name);
      const result = await window.iris.cookies.import(profileId, parsed.cookies, "overwrite");
      imported += result.added + result.updated;
    }
    await window.iris.log.add(profileId, "cookies_imported", `Imported ${imported} cookies from ${files.length} file(s)`);
    await reload();
    alert(`Imported ${imported} cookies.`);
  };

  const handleSelectAll = (checked: boolean) => {
    setSelectedIds(checked ? new Set(filtered.map((profile) => profile.id)) : new Set());
  };

  const handleToggleProfile = (id: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  /* ---------------------------------------------------------------------- */
  /* Bulk actions                                                           */
  /* ---------------------------------------------------------------------- */

  const selectedIdsArray = Array.from(selectedIds);

  const clearSelection = () => setSelectedIds(new Set());

  const handleBulkAddTag = async (tagId: string) => {
    if (!tagId) return;
    await window.iris.profiles.batchAddTag(selectedIdsArray, tagId);
    await window.iris.log.add(null, "profiles_tagged", `Added tag to ${selectedIdsArray.length} profiles`);
    await reload();
  };

  const handleBulkRemoveTag = async (tagId: string) => {
    if (!tagId) return;
    await window.iris.profiles.batchRemoveTag(selectedIdsArray, tagId);
    await reload();
  };

  const handleBulkMove = async (folderId: string) => {
    await window.iris.profiles.batchMoveToFolder(selectedIdsArray, folderId || null);
    await window.iris.log.add(null, "profiles_moved", `Moved ${selectedIdsArray.length} profiles`);
    await reload();
  };

  const handleBulkDelete = async () => {
    if (selectedIdsArray.length === 0) return;
    if (!confirm(`Move ${selectedIdsArray.length} profile(s) to Trash?`)) return;
    await window.iris.profiles.batchSoftDelete(selectedIdsArray);
    await window.iris.log.add(null, "profiles_deleted", `Moved ${selectedIdsArray.length} profiles to trash`);
    clearSelection();
    await reload();
  };

  const handleBulkClone = async () => {
    const input = prompt(`Clone ${selectedIdsArray.length} selected profile(s) — how many copies of each?`, "1");
    if (input === null) return;
    const count = Math.max(1, Math.min(100, Number(input) || 1));
    for (const id of selectedIdsArray) await window.iris.profiles.clone(id, count);
    await reload();
  };

  const handleBulkProxy = async (proxyId: string) => {
    for (const id of selectedIdsArray) {
      await window.iris.profiles.update(id, { proxy_id: proxyId || undefined });
    }
    await window.iris.log.add(null, "profiles_proxy", `Set proxy for ${selectedIdsArray.length} profiles`);
    await reload();
  };

  const handleBulkPassword = async (set: boolean) => {
    let password = "";
    if (set) {
      const input = prompt("Password for selected profiles:");
      if (input === null) return;
      password = input;
    }
    const hashed = set ? await hashPassword(password) : undefined;
    for (const id of selectedIdsArray) {
      await window.iris.profiles.update(id, {
        password_protected: set ? 1 : 0,
        ...(set ? { password_hash: hashed } : {})
      });
    }
    await reload();
  };

  const handleBulkExport = async () => {
    const result = await window.iris.bundles.exportMany(selectedIdsArray, {
      includeCookies: true,
      includeProxyCredentials: false,
      passphrase: ""
    });
    if (result.canceled) return;
    alert(
      `Exported ${result.profileCount} profile(s) as one group.\n` +
      `Each profile is in its own folder inside the archive.`
    );
  };

  /* ---------------------------------------------------------------------- */
  /* Export / import / discovery                                            */
  /* ---------------------------------------------------------------------- */

  const handleExport = (profileId: string) => {
    setExportingProfileId(profileId);
    setExportModalOpen(true);
  };

  const handleExportConfirm = async () => {
    if (!exportingProfileId) return;
    const result = await window.iris.bundles.export(exportingProfileId, exportOptions);
    setExportModalOpen(false);
    setExportingProfileId(null);
    if (!result.canceled && result.filePath) {
      await window.iris.log.add(exportingProfileId, "profile_exported", `Exported to ${result.filePath}`);
      alert(`Exported to ${result.filePath}`);
    }
  };

  const handleImport = async () => {
    setImporting(true);
    const result = await window.iris.bundles.import(undefined, importPassphrase || undefined);
    setImporting(false);
    if (!result.canceled && result.result) {
      if (result.group) {
        const warnings = result.result.errors.length > 0
          ? `\n\nWarnings: ${result.result.errors.slice(0, 3).join(", ")}`
          : "";
        alert(
          `Imported group "${result.group.folderName}" with ` +
          `${result.group.profileIds.length} separate profile(s), each with its own data.` +
          warnings
        );
        await reload();
        return;
      }
      if (result.result.valid) {
        setImportResult(result.result);
        setImportModalOpen(true);
      } else {
        alert(`Import failed: ${result.result.errors.join(", ")}`);
      }
    }
  };

  const handleImportConfirm = async () => {
    if (!importResult) return;
    const manifestProfile = importResult.manifest.profile;
    const profile = await window.iris.profiles.create({
      name: manifestProfile.name,
      note: manifestProfile.note,
      start_url: manifestProfile.startUrl,
      fingerprint_mode: importResult.manifest.fingerprint ? "manual" : "preset",
      fingerprint_json: importResult.manifest.fingerprint
        ? JSON.stringify(importResult.manifest.fingerprint)
        : undefined,
      start_urls_json: manifestProfile.startUrls ? JSON.stringify(manifestProfile.startUrls) : undefined,
      bookmarks_json: manifestProfile.bookmarks ? JSON.stringify(manifestProfile.bookmarks) : undefined,
      storage_json: manifestProfile.storage ? JSON.stringify(manifestProfile.storage) : undefined,
      extensions_json: manifestProfile.extensions ? JSON.stringify(manifestProfile.extensions) : undefined,
      icon: manifestProfile.icon,
      flags: manifestProfile.flags,
      source_browser: manifestProfile.sourceBrowser,
      source_os: manifestProfile.sourceOs,
      imported_at: Date.now()
    });
    if (importResult.cookies.length > 0) {
      await window.iris.cookies.import(profile.id, importResult.cookies, "overwrite");
    }
    if (importResult.manifest.proxy) {
      const proxy = await window.iris.proxies.create({
        label: importResult.manifest.proxy.label,
        type: importResult.manifest.proxy.type,
        host: importResult.manifest.proxy.host,
        port: importResult.manifest.proxy.port,
        username: importResult.manifest.proxy.username,
        password: importResult.manifest.proxy.password
      });
      await window.iris.profiles.update(profile.id, { proxy_id: proxy.id });
    }
    if (Array.isArray(manifestProfile.extensions) && manifestProfile.extensions.length > 0) {
      const extensionIds = manifestProfile.extensions
        .map((item: any) => (typeof item === "string" ? item : item?.id))
        .filter((id: unknown): id is string => typeof id === "string" && id.length > 0);
      if (extensionIds.length > 0) {
        try {
          await window.iris.extensions.setAssignments(profile.id, extensionIds);
        } catch {}
      }
    }
    await window.iris.log.add(profile.id, "profile_imported", `Imported bundle: ${importResult.manifest.profile.name}`);
    setImportModalOpen(false);
    setImportResult(null);
    setImportPassphrase("");
    await reload();
  };

  const handleIrisportImport = async () => {
    setIrisportImporting(true);
    const result = await window.iris.irisport.import(irisportPassphrase || undefined);
    setIrisportImporting(false);
    if (!result.canceled && result.result) {
      if (result.result.valid) {
        setIrisportResult(result.result);
        setIrisportModalOpen(true);
      } else {
        alert(`Import failed: ${(result.result.errors || []).join(", ")}`);
      }
    }
  };

  const handleIrisportConfirm = async () => {
    if (!irisportResult) return;
    const profileName = `${irisportResult.manifest.sourceProfileName} (Remote)`;
    const folderId = selectedFolderId === "all" || selectedFolderId === "ungrouped" ? null : selectedFolderId;
    const geo = irisportResult.egress
      ? {
          country: irisportResult.egress.country,
          region: irisportResult.egress.region,
          city: irisportResult.egress.city,
          asn: irisportResult.egress.asn,
          ipType: irisportResult.egress.ipType,
          timezone: irisportResult.egress.timezone
        }
      : expectedGeo;
    const result = await window.iris.irisport.createProfile(irisportResult, profileName, folderId, egressMode, geo);
    setIrisportModalOpen(false);
    setIrisportResult(null);
    setIrisportPassphrase("");
    setEgressMode("proxy");
    setExpectedGeo(null);
    await reload();
    await window.iris.log.add(result.profileId, "profile_imported_remote", "Imported from .irisport bundle");
    alert(`Profile created${result.proxyId ? " with proxy" : ""}.`);
  };

  const handleDiscovery = async () => {
    setDiscoveryModalOpen(true);
    setDiscovering(true);
    setDiscoveredProfiles([]);
    setSelectedDiscoveredProfiles(new Set());
    const discovered = await window.iris.discovery.scan();
    setDiscoveredProfiles(discovered);
    setDiscovering(false);
  };

  const handleDiscoveryImport = async () => {
    setImportingProfiles(new Set(selectedDiscoveredProfiles));
    for (const profilePath of selectedDiscoveredProfiles) {
      const discovered = discoveredProfiles.find((profile) => profile.profilePath === profilePath);
      if (!discovered) continue;
      try {
        const folderId = selectedFolderId === "all" || selectedFolderId === "ungrouped" ? null : selectedFolderId;
        const result = await window.iris.discovery.importProfile(profilePath, discovered.displayName, folderId);
        await window.iris.log.add(result.id, "profile_imported_local", `Imported from ${discovered.browser}`);
      } catch (error) {
        console.error(`Failed to import ${profilePath}:`, error);
      }
    }
    setImportingProfiles(new Set());
    setSelectedDiscoveredProfiles(new Set());
    setDiscoveryModalOpen(false);
    await reload();
  };

  const filteredDiscovered = useMemo(
    () =>
      discoveredProfiles.filter(
        (profile) =>
          (discoveryBrowserFilter === "all" || profile.browser === discoveryBrowserFilter) &&
          (discoverySearch === "" || profile.displayName.toLowerCase().includes(discoverySearch.toLowerCase()))
      ),
    [discoveredProfiles, discoveryBrowserFilter, discoverySearch]
  );

  /* ---------------------------------------------------------------------- */
  /* Folder management                                                      */
  /* ---------------------------------------------------------------------- */

  const handleCreateFolder = async () => {
    const name = prompt("Folder name:");
    if (!name?.trim()) return;
    await window.iris.folders.create({ name: name.trim(), color: "#0B7285" });
    await reload();
  };

  const handleRenameFolder = async (folder: Folder) => {
    const name = prompt("Rename folder:", folder.name);
    if (!name?.trim()) return;
    await window.iris.folders.update(folder.id, { name: name.trim() });
    await reload();
  };

  const handleDeleteFolder = async (folder: Folder) => {
    if (!confirm(`Delete folder "${folder.name}"? Profiles will move to Ungrouped.`)) return;
    await window.iris.folders.delete(folder.id);
    if (selectedFolderId === folder.id) setSelectedFolderId("all");
    await reload();
  };

  const handleFolderDrop = async (folderId: string | null) => {
    if (!draggedProfileId) return;
    await window.iris.profiles.moveToFolder(draggedProfileId, folderId);
    setDraggedProfileId(null);
    await reload();
  };

  /* ---------------------------------------------------------------------- */
  /* Keyboard / menu events                                                 */
  /* ---------------------------------------------------------------------- */

  const focusSearch = () => {
    const input = document.getElementById("profiles-search") as HTMLInputElement | null;
    input?.focus();
    input?.select();
  };

  useEffect(() => {
    const handleCreateProfile = () => handleCreate();
    const handleFocusSearch = () => focusSearch();
    const handleQuick = () => handleQuickCreate("windows");
    const handleSelectAllEvent = () =>
      setSelectedIds((prev) =>
        filtered.length > 0 && filtered.every((profile) => prev.has(profile.id))
          ? new Set()
          : new Set(filtered.map((profile) => profile.id))
      );
    const handleLaunchSelectedEvent = () => handleLaunchSelected();
    const handleStopSelectedEvent = () => handleStopSelected();
    const handleDeleteSelectedEvent = () => handleBulkDelete();
    const handleSetProxyEvent = () => {
      if (selectedIds.size === 0) return;
      setBulkProxyId("");
      setBulkDialog("proxy");
    };
    const handleSetTagsEvent = () => {
      if (selectedIds.size === 0) return;
      setBulkTagId(tags[0]?.id || "");
      setBulkDialog("tags");
    };
    const handleExportSelectedEvent = () => handleBulkExport();
    const handleRefreshEvent = () => reload();
    const handleToggleTags = () =>
      setColumns((prev) => (prev.includes("tags") ? prev.filter((key) => key !== "tags") : [...prev, "tags"]));
    const handleClose = () => {
      setPanelOpen(false);
      setBulkDialog(null);
    };

    window.addEventListener("iris:create-profile", handleCreateProfile);
    window.addEventListener("iris:focus-search", handleFocusSearch);
    window.addEventListener("iris:quick-profile", handleQuick);
    window.addEventListener("iris:select-all", handleSelectAllEvent);
    window.addEventListener("iris:launch-selected", handleLaunchSelectedEvent);
    window.addEventListener("iris:stop-selected", handleStopSelectedEvent);
    window.addEventListener("iris:delete-selected", handleDeleteSelectedEvent);
    window.addEventListener("iris:set-proxy", handleSetProxyEvent);
    window.addEventListener("iris:set-tags", handleSetTagsEvent);
    window.addEventListener("iris:export-selected", handleExportSelectedEvent);
    window.addEventListener("iris:refresh", handleRefreshEvent);
    window.addEventListener("iris:toggle-tags", handleToggleTags);
    window.addEventListener("iris:close-drawer", handleClose);
    return () => {
      window.removeEventListener("iris:create-profile", handleCreateProfile);
      window.removeEventListener("iris:focus-search", handleFocusSearch);
      window.removeEventListener("iris:quick-profile", handleQuick);
      window.removeEventListener("iris:select-all", handleSelectAllEvent);
      window.removeEventListener("iris:launch-selected", handleLaunchSelectedEvent);
      window.removeEventListener("iris:stop-selected", handleStopSelectedEvent);
      window.removeEventListener("iris:delete-selected", handleDeleteSelectedEvent);
      window.removeEventListener("iris:set-proxy", handleSetProxyEvent);
      window.removeEventListener("iris:set-tags", handleSetTagsEvent);
      window.removeEventListener("iris:export-selected", handleExportSelectedEvent);
      window.removeEventListener("iris:refresh", handleRefreshEvent);
      window.removeEventListener("iris:toggle-tags", handleToggleTags);
      window.removeEventListener("iris:close-drawer", handleClose);
    };
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const isMac = navigator.platform.toUpperCase().includes("MAC");
      const modifier = isMac ? event.metaKey : event.ctrlKey;
      if (modifier && event.key.toLowerCase() === "f") {
        event.preventDefault();
        focusSearch();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  /* ---------------------------------------------------------------------- */
  /* Render                                                                 */
  /* ---------------------------------------------------------------------- */

  const proxyOptions = [
    { value: "", label: "Direct (no proxy)" },
    ...proxies.map((proxy) => ({ value: proxy.id, label: proxy.label }))
  ];
  const robotInstance = robotProfileId ? instances.get(robotProfileId) : undefined;
  const robotRunning = Boolean(robotInstance) && robotInstance!.status !== "crashed";

  return (
    <>
      <div className="iris-studio-bg flex h-full min-h-0 flex-col">
        {/* Header */}
        <div className="flex flex-wrap items-center gap-3 px-4 pb-2 pt-3.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-iris-text">Profiles</h1>
            <span className="rounded-full border border-iris-border bg-iris-bg-raised px-2.5 py-0.5 text-[11px] font-medium text-iris-text-dim shadow-sm">
              <span className="font-semibold text-iris-text">{profiles.length}</span> / {PROFILE_LIMIT}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-iris-success-soft px-2.5 py-0.5 text-[11px] font-semibold text-iris-success">
              <span className="h-1.5 w-1.5 rounded-full bg-iris-success" />
              {runningCount} online
            </span>
            {verifyingProfileId && <StatusDot tone="accent" pulse label="Verifying fingerprint" />}
          </div>

          <div className="ml-auto flex items-center gap-2">
            <QuickProfileMenu templates={templates} creating={quickCreating} onCreate={requestQuickCreate} />
            <Button
              size="sm"
              magnetic
              onClick={() => window.dispatchEvent(new CustomEvent("iris:create-profile"))}
            >
              <Plus className="h-3.5 w-3.5" />
              Add profile
            </Button>
            <Menu
              align="right"
              panelClassName="w-56"
              trigger={
                <IconButton label="More profile actions" variant="outline" size="sm">
                  <MoreHorizontal className="h-4 w-4" />
                </IconButton>
              }
            >
              <MenuItem icon={<Boxes className="h-3.5 w-3.5" />} onSelect={() => setBulkCreateOpen(true)}>
                Bulk Create
              </MenuItem>
              <MenuSeparator />
              <MenuItem icon={<FileText className="h-3.5 w-3.5" />} onSelect={handleImport} disabled={importing}>
                Import bundle (.iris)
              </MenuItem>
              <MenuItem icon={<Globe className="h-3.5 w-3.5" />} onSelect={handleIrisportImport} disabled={irisportImporting}>
                Import remote (.irisport)
              </MenuItem>
              <MenuItem icon={<Monitor className="h-3.5 w-3.5" />} onSelect={handleDiscovery}>
                Import from this machine
              </MenuItem>
              <MenuSeparator />
              <MenuItem icon={<Cookie className="h-3.5 w-3.5" />} onSelect={() => setCookieLogOpen(true)}>
                Import Cookie from LOG files
              </MenuItem>
              <MenuItem icon={<Boxes className="h-3.5 w-3.5" />} onSelect={() => setHarvestImportOpen(true)}>
                Import Browser Harvest (.zip)
              </MenuItem>
            </Menu>
          </div>
        </div>

        {/* Folder tabs */}
        <div className="mx-4 mb-2 flex items-center rounded-xl border border-iris-border bg-iris-bg-raised px-2 py-1 shadow-sm">
          <FolderTabs
            folders={folders}
            profiles={profiles}
            selectedFolderId={selectedFolderId}
            onSelect={setSelectedFolderId}
            onDropProfile={handleFolderDrop}
            onCreate={handleCreateFolder}
            onRename={handleRenameFolder}
            onDelete={handleDeleteFolder}
          />
        </div>

        {/* Filters */}
        <ProfileFilters
          search={search}
          onSearch={setSearch}
          tags={tags}
          selectedTagIds={selectedTagIds}
          noTags={noTags}
          onToggleTag={(tagId) => {
            setNoTags(false);
            setSelectedTagIds((prev) => {
              const next = new Set(prev);
              if (next.has(tagId)) next.delete(tagId);
              else next.add(tagId);
              return next;
            });
          }}
          onToggleNoTags={() => {
            setNoTags((value) => !value);
            setSelectedTagIds(new Set());
          }}
          onClearTags={() => {
            setSelectedTagIds(new Set());
            setNoTags(false);
          }}
          proxies={proxies}
          proxyFilter={proxyFilter}
          onProxyFilter={setProxyFilter}
          passwordFilter={passwordFilter}
          onPasswordFilter={setPasswordFilter}
          statusFilter={statusFilter}
          onStatusFilter={setStatusFilter}
          taskFilter={taskFilter}
          onTaskFilter={setTaskFilter}
          sortKey={sortKey}
          onSortKey={setSortKey}
          onRefresh={() => reload()}
          columns={columns}
          onColumnsChange={setColumns}
          onResetColumns={() => setColumns(DEFAULT_COLUMNS)}
          activeFilterCount={activeFilterCount}
          onResetFilters={() => {
            setProxyFilter("all");
            setPasswordFilter("all");
            setStatusFilter("all");
            setTaskFilter("all");
            setSelectedTagIds(new Set());
            setNoTags(false);
          }}
        />

        {/* Table */}
        <div className="iris-scroll min-h-0 flex-1 overflow-auto px-4 pb-2">
          {isLoading ? (
            <div className="space-y-px p-3">
              {Array.from({ length: 10 }).map((_, index) => (
                <div key={index} className="h-10 animate-pulse rounded bg-iris-bg-inset" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title={profiles.length === 0 ? "Create your first profile" : "No matching profiles"}
                description={
                  profiles.length === 0
                    ? "Spin up an isolated browser identity with its own fingerprint, cookies and proxy."
                    : "Try clearing the search, tags or filters."
                }
                icon={<Boxes className="h-7 w-7 text-iris-accent" />}
                action={
                  profiles.length === 0 ? (
                    <>
                      <Button size="sm" onClick={handleCreate}>
                        <Plus className="h-3.5 w-3.5" />
                        Create Profile
                      </Button>
                      <Button variant="secondary" size="sm" onClick={() => handleQuickCreate("windows")}>
                        Quick Profile
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setSearch("");
                        setSelectedTagIds(new Set());
                        setNoTags(false);
                        setSelectedFolderId("all");
                        setProxyFilter("all");
                        setPasswordFilter("all");
                        setStatusFilter("all");
                        setTaskFilter("all");
                      }}
                    >
                      Clear filters
                    </Button>
                  )
                }
              />
            </div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-iris-border bg-iris-bg-raised shadow-card">
            <ProfileTable
              profiles={pageItems}
              columns={columns}
              selected={selectedIds}
              instances={instances}
              proxies={proxies}
              folders={folders}
              taskCounts={taskCounts}
              sortKey={sortKey === "name_asc" ? "name_asc" : sortKey === "name_desc" ? "name_desc" : sortKey === "oldest" ? "created_asc" : "created_desc"}
              onSort={(key) =>
                setSortKey(
                  key === "name"
                    ? sortKey === "name_asc"
                      ? "name_desc"
                      : "name_asc"
                    : sortKey === "oldest"
                      ? "newest"
                      : "oldest"
                )
              }
              onToggle={handleToggleProfile}
              onToggleAll={handleSelectAll}
              onOpen={handleEdit}
              onQuickEdit={handleQuickEdit}
              onLaunch={launchProfile}
              onStop={handleStop}
              onEdit={handleEdit}
              onClone={handleClone}
              onCookieRobot={handleCookieRobot}
              onTasks={handleTasks}
              onExport={handleExport}
              onImportCookies={handleImportCookies}
              onMove={handleMove}
              onHistory={handleHistory}
              onDelete={handleDelete}
              onVerify={handleVerify}
              onDragStart={(event, id) => {
                setDraggedProfileId(id);
                event.dataTransfer.effectAllowed = "move";
              }}
              onDragEnd={() => setDraggedProfileId(null)}
              onShare={(profile) => setShareProfile(profile as ProfileWithTags)}
            />
            </div>
          )}
        </div>

        {/* Bulk selection bar */}
        {selectedIds.size > 0 && (
          <div className="iris-animate-in mx-4 mb-2 flex shrink-0 flex-wrap items-center gap-2 rounded-xl border border-iris-border bg-iris-bg-raised px-3 py-2 shadow-card">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-iris-accent-soft px-2.5 py-1 text-[11.5px] font-medium text-iris-accent">
              <span className="font-semibold">{selectedIds.size}</span> selected
            </span>
            <Select
              value=""
              onChange={(event) => {
                if (event.target.value) handleBulkAddTag(event.target.value);
              }}
              options={[{ value: "", label: "Add tags…" }, ...tags.map((tag) => ({ value: tag.id, label: tag.name }))]}
              className="h-7 w-28 text-xs"
              aria-label="Add tag to selected"
            />
            <Select
              value=""
              onChange={(event) => {
                if (event.target.value) handleBulkRemoveTag(event.target.value);
              }}
              options={[{ value: "", label: "Remove tags…" }, ...tags.map((tag) => ({ value: tag.id, label: tag.name }))]}
              className="h-7 w-32 text-xs"
              aria-label="Remove tag from selected"
            />
            <Select
              value=""
              onChange={(event) => {
                const value = event.target.value;
                if (!value) return;
                handleBulkMove(value === "ungrouped" ? "" : value);
              }}
              options={[
                { value: "", label: "Folder…" },
                ...folders.map((folder) => ({ value: folder.id, label: folder.name })),
                { value: "ungrouped", label: "Ungrouped" }
              ]}
              className="h-7 w-32 text-xs"
              aria-label="Move selected to folder"
            />
            <Select
              value=""
              onChange={(event) => {
                if (event.target.value) handleBulkProxy(event.target.value === "none" ? "" : event.target.value);
              }}
              options={[{ value: "", label: "Proxy / VPN…" }, { value: "none", label: "Direct" }, ...proxies.map((proxy) => ({ value: proxy.id, label: proxy.label }))]}
              className="h-7 w-36 text-xs"
              aria-label="Set proxy for selected"
            />
            <Select
              value=""
              onChange={(event) => {
                if (event.target.value === "set") handleBulkPassword(true);
                if (event.target.value === "remove") handleBulkPassword(false);
              }}
              options={[
                { value: "", label: "Password…" },
                { value: "set", label: "Set password" },
                { value: "remove", label: "Remove password" }
              ]}
              className="h-7 w-32 text-xs"
              aria-label="Set password for selected"
            />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                const first = profiles.find((profile) => selectedIds.has(profile.id));
                if (first) setShareProfile(first);
              }}
            >
              Share
            </Button>
            <Button variant="secondary" size="sm" onClick={handleBulkExport}>
              <Download className="h-3.5 w-3.5" />
              Export
            </Button>
            <Button variant="secondary" size="sm" onClick={handleBulkClone}>
              Clone
            </Button>
            <Button variant="danger" size="sm" onClick={handleBulkDelete}>
              <Trash2 className="h-3.5 w-3.5" />
              Trash
            </Button>
            <Button variant="ghost" size="sm" onClick={clearSelection}>
              Clear
            </Button>
          </div>
        )}

        {/* Pagination */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-iris-border px-4 py-1.5">
          <span className="text-[11px] text-iris-text-dim">
            {rangeStart}-{rangeEnd} of {filtered.length}
            {filtered.length !== profiles.length && (
              <span className="text-iris-text-muted"> (filtered from {profiles.length})</span>
            )}
          </span>
          <div className="flex items-center gap-1.5">
            <Select
              value={String(pageSize)}
              onChange={(event) => setPageSize(Number(event.target.value))}
              options={PAGE_SIZES.map((size) => ({ value: String(size), label: `${size} / page` }))}
              className="h-7 w-28 text-xs"
              aria-label="Profiles per page"
            />
            <IconButton label="First page" variant="outline" size="sm" disabled={safePage === 0} onClick={() => setPage(0)}>
              <ChevronsLeft className="h-3.5 w-3.5" />
            </IconButton>
            <IconButton
              label="Previous page"
              variant="outline"
              size="sm"
              disabled={safePage === 0}
              onClick={() => setPage((value) => Math.max(0, value - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </IconButton>
            <span className="min-w-[72px] text-center text-[11px] tabular-nums text-iris-text-dim">
              {safePage + 1} / {pageCount}
            </span>
            <IconButton
              label="Next page"
              variant="outline"
              size="sm"
              disabled={safePage >= pageCount - 1}
              onClick={() => setPage((value) => Math.min(pageCount - 1, value + 1))}
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </IconButton>
            <IconButton
              label="Last page"
              variant="outline"
              size="sm"
              disabled={safePage >= pageCount - 1}
              onClick={() => setPage(pageCount - 1)}
            >
              <ChevronsRight className="h-3.5 w-3.5" />
            </IconButton>
          </div>
        </div>
      </div>

      <input
        ref={importCookiesInputRef}
        type="file"
        multiple
        accept=".json,.txt,.csv,.cookies"
        className="hidden"
        onChange={(event) => {
          handleImportCookiesFiles(event.target.files);
          event.target.value = "";
        }}
      />

      {/* Bulk proxy / tags dialogs */}
      {bulkDialog === "proxy" && (
        <ModalShell title="Set proxy / VPN" onClose={() => setBulkDialog(null)}>
          <div className="space-y-3">
            <p className="text-xs text-iris-text-dim">
              Apply to {selectedIds.size} selected profile{selectedIds.size === 1 ? "" : "s"}.
            </p>
            <Select
              value={bulkProxyId}
              onChange={(event) => setBulkProxyId(event.target.value)}
              options={proxyOptions}
              className="h-8"
              aria-label="Proxy"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setBulkDialog(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={async () => {
                  await handleBulkProxy(bulkProxyId);
                  setBulkDialog(null);
                }}
              >
                Apply
              </Button>
            </div>
          </div>
        </ModalShell>
      )}

      {bulkDialog === "tags" && (
        <ModalShell title="Set tags" onClose={() => setBulkDialog(null)}>
          <div className="space-y-3">
            <p className="text-xs text-iris-text-dim">
              Apply to {selectedIds.size} selected profile{selectedIds.size === 1 ? "" : "s"}.
            </p>
            <Select
              value={bulkTagId}
              onChange={(event) => setBulkTagId(event.target.value)}
              options={[{ value: "", label: "Choose a tag…" }, ...tags.map((tag) => ({ value: tag.id, label: tag.name }))]}
              className="h-8"
              aria-label="Tag"
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setBulkDialog(null)}>
                Cancel
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={async () => {
                  await handleBulkRemoveTag(bulkTagId);
                  setBulkDialog(null);
                }}
              >
                Remove
              </Button>
              <Button
                size="sm"
                onClick={async () => {
                  await handleBulkAddTag(bulkTagId);
                  setBulkDialog(null);
                }}
              >
                Add
              </Button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Quick Profile location */}
      {quickDialog && (
        <ModalShell title="Quick Profile · location" onClose={() => setQuickDialog(null)}>
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-iris-text-muted">
              Choose where this profile should appear to be. The timezone and language are
              generated to match, so the fingerprint agrees with the proxy's exit country.
            </p>
            <Select
              label="Country"
              value={quickCountry}
              options={COUNTRY_OPTIONS.map((option) => ({
                value: option.code,
                label: `${option.name} (${option.code})`
              }))}
              onChange={(event) => {
                const code = event.target.value;
                const country = COUNTRY_OPTIONS.find((option) => option.code === code);
                setQuickCountry(code);
                if (country) setQuickTimezone(country.timezone);
              }}
            />
            <Select
              label="Timezone"
              value={quickTimezone}
              options={(timezoneOptions.includes(quickTimezone)
                ? timezoneOptions
                : [quickTimezone, ...timezoneOptions]
              ).map((zone) => ({ value: zone, label: zone }))}
              onChange={(event) => setQuickTimezone(event.target.value)}
            />
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setQuickDialog(null)}>
                Cancel
              </Button>
              <Button size="sm" onClick={confirmQuickCreate} disabled={quickCreating}>
                {quickCreating ? "Creating…" : "Create profile"}
              </Button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Quick edit */}
      {quickEditProfile && (
        <ModalShell title="Quick edit" onClose={() => setQuickEditProfile(null)}>
          <div className="space-y-3">
            <Input
              label={`Name (${quickEditName.length}/${PROFILE_NAME_MAX})`}
              value={quickEditName}
              onChange={(event) => setQuickEditName(event.target.value)}
              maxLength={PROFILE_NAME_MAX}
              autoFocus
            />
            <label className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-iris-text-dim">
                Description ({quickEditNote.length}/{PROFILE_NOTE_MAX})
              </span>
              <textarea
                value={quickEditNote}
                onChange={(event) => setQuickEditNote(event.target.value)}
                rows={3}
                maxLength={PROFILE_NOTE_MAX}
                placeholder="Optional description"
                className="w-full resize-y rounded-md border border-iris-border bg-iris-bg-inset px-2.5 py-2 text-[13px] text-iris-text placeholder:text-iris-text-muted focus:border-iris-accent focus:outline-none focus:ring-2 focus:ring-iris-accent/20"
              />
            </label>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setQuickEditProfile(null)}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleQuickEditSave} disabled={!quickEditName.trim()}>
                Save
              </Button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* History */}
      {historyProfile && (
        <ModalShell title={`History · ${historyProfile.name}`} onClose={() => setHistoryProfile(null)} wide>
          <div className="iris-scroll max-h-[420px] space-y-1 overflow-auto">
            {historyLogs.length === 0 ? (
              <p className="py-6 text-center text-xs text-iris-text-muted">No activity recorded.</p>
            ) : (
              historyLogs.map((log) => (
                <div key={log.id} className="flex items-start gap-3 rounded border border-iris-border/70 px-2.5 py-1.5">
                  <span className="w-[120px] shrink-0 text-[10px] tabular-nums text-iris-text-muted">
                    {new Date(log.ts).toLocaleString()}
                  </span>
                  <span className="w-[140px] shrink-0 truncate text-[11px] font-medium text-iris-text-dim">
                    {log.action}
                  </span>
                  <span className="min-w-0 flex-1 text-[11px] text-iris-text">{log.detail}</span>
                </div>
              ))
            )}
          </div>
        </ModalShell>
      )}

      {/* Tasks */}
      {tasksProfile && (
        <ModalShell title={`Tasks · ${tasksProfile.name}`} onClose={() => setTasksProfile(null)} wide>
          <div className="iris-scroll max-h-[420px] space-y-1 overflow-auto">
            {profileTasks.length === 0 ? (
              <p className="py-6 text-center text-xs text-iris-text-muted">No tasks for this profile.</p>
            ) : (
              profileTasks.map((task) => (
                <div key={task.id} className="flex items-center gap-3 rounded border border-iris-border/70 px-2.5 py-1.5">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] font-medium text-iris-text">{task.name}</div>
                    <div className="truncate text-[10px] text-iris-text-muted">
                      Due {new Date(task.due_at).toLocaleString()} · {task.description || "No description"}
                    </div>
                  </div>
                  <Badge
                    variant={task.status === "triggered" ? "warn" : task.status === "resolved" ? "success" : "default"}
                  >
                    {task.status}
                  </Badge>
                  {task.status !== "resolved" && (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={async () => {
                        await window.iris.tasks.resolve(task.id);
                        const list = await window.iris.tasks.list(tasksProfile.id);
                        setProfileTasks(list);
                        await reload();
                      }}
                    >
                      Resolve
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </ModalShell>
      )}

      {/* Bulk create */}
      <BulkCreateDialog
        isOpen={bulkCreateOpen}
        onClose={() => setBulkCreateOpen(false)}
        onCreated={reload}
        templates={templates}
        folders={folders}
        proxies={proxies}
        existingNames={profiles.map((profile) => profile.name)}
      />

      {/* Export */}
      {exportModalOpen && (
        <ModalShell title="Export profile" onClose={() => setExportModalOpen(false)}>
          <div className="space-y-3">
            <label className="flex items-center gap-2 text-[13px] text-iris-text">
              <input
                type="checkbox"
                checked={exportOptions.includeCookies}
                onChange={(event) => setExportOptions({ ...exportOptions, includeCookies: event.target.checked })}
              />
              Include cookies
            </label>
            <label className="flex items-center gap-2 text-[13px] text-iris-text">
              <input
                type="checkbox"
                checked={exportOptions.includeProxyCredentials}
                onChange={(event) =>
                  setExportOptions({ ...exportOptions, includeProxyCredentials: event.target.checked })
                }
              />
              Include proxy credentials
            </label>
            {exportOptions.includeProxyCredentials && (
              <Input
                label="Passphrase for encryption"
                type="password"
                value={exportOptions.passphrase}
                onChange={(event) => setExportOptions({ ...exportOptions, passphrase: event.target.value })}
                placeholder="Enter passphrase"
              />
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button variant="ghost" size="sm" onClick={() => setExportModalOpen(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleExportConfirm}>
                Export
              </Button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Import bundle */}
      {importModalOpen && importResult && (
        <ModalShell title="Import profile" onClose={() => setImportModalOpen(false)}>
          <div className="space-y-3">
            <div>
              <div className="text-[10px] uppercase tracking-wide text-iris-text-muted">Name</div>
              <div className="text-[13px] text-iris-text">{importResult.manifest.profile.name}</div>
            </div>
            {importResult.manifest.profile.note && (
              <div>
                <div className="text-[10px] uppercase tracking-wide text-iris-text-muted">Note</div>
                <div className="text-[13px] text-iris-text">{importResult.manifest.profile.note}</div>
              </div>
            )}
            <div>
              <div className="text-[10px] uppercase tracking-wide text-iris-text-muted">Cookies</div>
              <div className="text-[13px] text-iris-text">{importResult.manifest.cookieCount} cookies</div>
            </div>
            {importResult.manifest.proxy && (
              <div>
                <div className="text-[10px] uppercase tracking-wide text-iris-text-muted">Proxy</div>
                <div className="text-[13px] text-iris-text">
                  {importResult.manifest.proxy.label} ({importResult.manifest.proxy.host}:{importResult.manifest.proxy.port})
                </div>
              </div>
            )}
            {importResult.manifest.hasCredentials && importResult.manifest.proxy && !importResult.manifest.proxy.password && (
              <Input
                label="Passphrase for decryption"
                type="password"
                value={importPassphrase}
                onChange={(event) => setImportPassphrase(event.target.value)}
                placeholder="Enter passphrase"
              />
            )}
            <div className="flex justify-end gap-2 pt-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setImportModalOpen(false);
                  setImportResult(null);
                  setImportPassphrase("");
                }}
              >
                Cancel
              </Button>
              <Button size="sm" onClick={handleImportConfirm}>
                Import
              </Button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Irisport import */}
      {irisportModalOpen && irisportResult && (
        <ModalShell title="Import remote environment" onClose={() => setIrisportModalOpen(false)} wide>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 rounded border border-iris-border bg-iris-bg-inset/60 p-2.5 text-[11px]">
              <div>
                <div className="text-iris-text-muted">Source browser</div>
                <div className="text-iris-text">{irisportResult.manifest.sourceBrowser}</div>
              </div>
              <div>
                <div className="text-iris-text-muted">Source OS</div>
                <div className="text-iris-text">{irisportResult.manifest.sourceOS}</div>
              </div>
              <div>
                <div className="text-iris-text-muted">Profile name</div>
                <div className="text-iris-text">{irisportResult.manifest.sourceProfileName}</div>
              </div>
              <div>
                <div className="text-iris-text-muted">Cookies</div>
                <div className="text-iris-text">{irisportResult.cookies?.length || 0}</div>
              </div>
            </div>
            <div className="rounded border border-iris-border bg-iris-bg-inset/60 p-2.5">
              <div className="mb-1.5 text-[11px] font-medium text-iris-text-dim">Egress mode</div>
              <div className="space-y-1.5">
                {(
                  [
                    ["proxy", "Use a proxy"],
                    ["vpn", "Use my VPN"],
                    ["direct", "Use my direct connection"]
                  ] as const
                ).map(([value, label]) => (
                  <label key={value} className="flex items-center gap-2 text-[12px] text-iris-text">
                    <input
                      type="radio"
                      name="egressMode"
                      value={value}
                      checked={egressMode === value}
                      onChange={() => setEgressMode(value)}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setIrisportModalOpen(false);
                  setIrisportResult(null);
                  setIrisportPassphrase("");
                  setEgressMode("proxy");
                  setExpectedGeo(null);
                }}
              >
                Cancel
              </Button>
              <Button size="sm" onClick={handleIrisportConfirm}>
                Create profile
              </Button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Discovery */}
      {discoveryModalOpen && (
        <ModalShell title="Import from this machine" onClose={() => setDiscoveryModalOpen(false)} wide>
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-iris-text-muted" />
                <Input
                  value={discoverySearch}
                  onChange={(event) => setDiscoverySearch(event.target.value)}
                  placeholder="Search discovered profiles..."
                  className="pl-8"
                />
              </div>
              <Select
                value={discoveryBrowserFilter}
                onChange={(event) => setDiscoveryBrowserFilter(event.target.value)}
                options={[
                  { value: "all", label: "All browsers" },
                  { value: "Chrome", label: "Chrome" },
                  { value: "Edge", label: "Edge" },
                  { value: "Brave", label: "Brave" },
                  { value: "Vivaldi", label: "Vivaldi" },
                  { value: "Opera", label: "Opera" },
                  { value: "Firefox", label: "Firefox" }
                ]}
                className="h-8 w-40 text-xs"
                aria-label="Filter by browser"
              />
            </div>

            {discovering ? (
              <div className="py-10 text-center text-xs text-iris-text-dim">Scanning for browser profiles…</div>
            ) : (
              <>
                <div className="iris-scroll max-h-80 overflow-auto rounded border border-iris-border">
                  <Table
                    columns={[
                      { key: "select", label: "" },
                      { key: "browser", label: "Browser" },
                      { key: "profile", label: "Profile" },
                      { key: "cookies", label: "Cookies" },
                      { key: "logins", label: "Logins" },
                      { key: "status", label: "Status" }
                    ]}
                    data={filteredDiscovered.map((profile) => ({
                      select: (
                        <input
                          type="checkbox"
                          checked={selectedDiscoveredProfiles.has(profile.profilePath)}
                          disabled={profile.isLocked}
                          onChange={(event) => {
                            setSelectedDiscoveredProfiles((prev) => {
                              const next = new Set(prev);
                              if (event.target.checked) next.add(profile.profilePath);
                              else next.delete(profile.profilePath);
                              return next;
                            });
                          }}
                        />
                      ),
                      browser: <span className="text-xs text-iris-text">{profile.browser}</span>,
                      profile: <span className="text-xs text-iris-text">{profile.displayName}</span>,
                      cookies: <span className="text-xs text-iris-text-dim">{profile.cookieCount}</span>,
                      logins: <span className="text-xs text-iris-text-dim">{profile.estimatedLogins}</span>,
                      status: profile.isLocked ? (
                        <Badge variant="danger">Locked</Badge>
                      ) : (
                        <Badge variant="success">Ready</Badge>
                      )
                    }))}
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-iris-text-dim">
                  <span>{selectedDiscoveredProfiles.size} selected</span>
                  <span>Total: {discoveredProfiles.length}</span>
                </div>
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setDiscoveryModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    size="sm"
                    onClick={handleDiscoveryImport}
                    disabled={selectedDiscoveredProfiles.size === 0 || importingProfiles.size > 0}
                  >
                    {importingProfiles.size > 0
                      ? `Importing (${importingProfiles.size}/${selectedDiscoveredProfiles.size})…`
                      : "Import selected"}
                  </Button>
                </div>
              </>
            )}
          </div>
        </ModalShell>
      )}

      {/* Fingerprint validation */}
      {consistencyIssues.length > 0 && (
        <ModalShell title="Fingerprint validation errors" onClose={() => setConsistencyIssues([])}>
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-[12px] text-iris-danger">
              <AlertCircle className="h-4 w-4" />
              Resolve these before launching or saving.
            </div>
            <div className="iris-scroll max-h-64 space-y-1.5 overflow-auto">
              {consistencyIssues.map((issue, index) => (
                <div
                  key={index}
                  className={cn(
                    "rounded border p-2 text-[11px]",
                    issue.severity === "error"
                      ? "border-iris-danger/40 bg-iris-danger-soft"
                      : "border-iris-warn/40 bg-iris-warn-soft"
                  )}
                >
                  <div className="font-medium text-iris-text">{issue.field}</div>
                  <div className="text-iris-text-dim">{issue.message}</div>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" size="sm" onClick={() => setConsistencyIssues([])}>
                Cancel
              </Button>
              <Button size="sm" onClick={() => setConsistencyIssues([])}>
                Override &amp; continue
              </Button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Verifier report */}
      {verifierReport && (
        <ModalShell title="Fingerprint verification" onClose={() => setVerifierReport(null)} wide>
          <div className="space-y-3">
            <div className="text-center">
              <div
                className={cn(
                  "text-3xl font-bold",
                  verifierReport.score >= 90
                    ? "text-iris-success"
                    : verifierReport.score >= 70
                      ? "text-iris-warn"
                      : "text-iris-danger"
                )}
              >
                {verifierReport.score}/100
              </div>
              <div className="text-[11px] text-iris-text-muted">Consistency score</div>
            </div>
            <div className="iris-scroll max-h-72 space-y-1.5 overflow-auto">
              {verifierReport.results.map((result, index) => (
                <div
                  key={index}
                  className={cn(
                    "rounded border p-2",
                    result.pass ? "border-iris-success/40 bg-iris-success-soft" : "border-iris-danger/40 bg-iris-danger-soft"
                  )}
                >
                  <div className="flex items-center gap-1.5 text-[12px] font-medium text-iris-text">
                    {result.pass ? (
                      <CheckCircle className="h-3.5 w-3.5 text-iris-success" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-iris-danger" />
                    )}
                    {result.name}
                  </div>
                  <div className="mt-0.5 text-[10px] text-iris-text-dim">
                    Expected: {result.expected} · Actual: {result.actual}
                  </div>
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <Button size="sm" onClick={() => setVerifierReport(null)}>
                Close
              </Button>
            </div>
          </div>
        </ModalShell>
      )}

      {egressPrompt && (
        <EgressMismatchDialog
          profileName={egressPrompt.profile.name}
          egress={egressPrompt.egress}
          proxies={proxies}
          busy={egressBusy}
          onUseProxy={handleEgressUseProxy}
          onContinueDirect={handleEgressContinueDirect}
          onClose={() => setEgressPrompt(null)}
        />
      )}

      {robotProfileId && (
        <CookieRobotDialog
          isOpen
          onClose={() => setRobotProfileId(null)}
          profileId={robotProfileId}
          profileName={profiles.find((profile) => profile.id === robotProfileId)?.name}
          isRunning={robotRunning}
          onLaunchProfile={async () => {
            await launchProfile(robotProfileId);
          }}
          onFinished={() => reload()}
        />
      )}

      <CookieLogImportDialog
        isOpen={cookieLogOpen}
        onClose={() => setCookieLogOpen(false)}
        onImported={() => {
          void reload();
        }}
      />

      <BrowserHarvestImportDialog
        isOpen={harvestImportOpen}
        onClose={() => setHarvestImportOpen(false)}
        onImported={() => {
          void reload();
        }}
      />

      <ShareProfileDialog profile={shareProfile} onClose={() => setShareProfile(null)} />

      <ProfileLaunchOverlay
        flow={launchFlow}
        onClose={() => setLaunchFlow(null)}
        onStop={(profileId) => {
          void handleStop(profileId);
          setLaunchFlow(null);
        }}
      />

      <ProfilePanel
        isOpen={panelOpen}
        onClose={() => setPanelOpen(false)}
        profile={editingProfile}
        folders={folders}
        tags={tags}
        proxies={proxies}
        onSave={handleSave}
        consistencyIssues={consistencyIssues}
      />
    </>
  );
}

function ModalShell({
  title,
  onClose,
  children,
  wide
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(16,24,40,0.45)] p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className={cn(
          "iris-animate-in max-h-[90vh] w-full overflow-auto rounded-lg border border-iris-border bg-iris-bg-raised shadow-pop",
          wide ? "max-w-2xl" : "max-w-md"
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-iris-border px-4 py-2.5">
          <h2 className="truncate text-[13px] font-semibold text-iris-text">{title}</h2>
          <IconButton label="Close" variant="ghost" size="sm" onClick={onClose}>
            <XCircle className="h-4 w-4" />
          </IconButton>
        </div>
        <div className="px-4 py-3">{children}</div>
      </div>
    </div>
  );
}
