import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  CheckCircle,
  Copy,
  Database,
  ExternalLink,
  Folder as FolderIcon,
  FolderOpen,
  Info,
  KeyRound,
  Keyboard,
  LayoutGrid,
  Moon,
  Palette,
  Pencil,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings2,
  Shield,
  Sun,
  Tag as TagIcon,
  Trash2,
  User
} from "lucide-react";
import {
  Badge,
  Button,
  IconButton,
  Input,
  Modal,
  PageHeader,
  SegmentedControl,
  Select,
  Toggle
} from "../components/ui";
import { Logo } from "../components/brand";
import { ACCENT_PRESETS, useTheme, type Theme } from "../components/ThemeProvider";
import { cn } from "../lib/utils";
import { ApiTokensSection } from "../components/settings/ApiTokensSection";
import {
  ColorPicker,
  PALETTE,
  SettingsRow,
  SettingsSection,
  toFileUrl
} from "../components/settings/primitives";
import type { Folder, Tag } from "../../shared/ipc";

/* -------------------------------------------------------------------------- */
/* Local preferences                                                          */
/* -------------------------------------------------------------------------- */

type SettingsTab =
  | "account"
  | "appearance"
  | "tokens"
  | "additional"
  | "folders"
  | "tags"
  | "hotkeys"
  | "about";

const TABS: {
  id: SettingsTab;
  label: string;
  icon: React.ReactNode;
  hint: string;
}[] = [
  { id: "account", label: "Account", icon: <User className="h-4 w-4" />, hint: "Workspace identity" },
  { id: "appearance", label: "Appearance", icon: <Palette className="h-4 w-4" />, hint: "Palette & density" },
  { id: "tokens", label: "API Tokens", icon: <KeyRound className="h-4 w-4" />, hint: "Local automation" },
  { id: "additional", label: "Additional", icon: <Settings2 className="h-4 w-4" />, hint: "Storage & health" },
  { id: "folders", label: "Folders", icon: <FolderIcon className="h-4 w-4" />, hint: "Group profiles" },
  { id: "tags", label: "Tags", icon: <TagIcon className="h-4 w-4" />, hint: "Cross-folder labels" },
  { id: "hotkeys", label: "Hotkeys", icon: <Keyboard className="h-4 w-4" />, hint: "Keyboard reference" },
  { id: "about", label: "About", icon: <Info className="h-4 w-4" />, hint: "Version & links" }
];

const LANGUAGE_OPTIONS = [
  { value: "en", label: "English" },
  { value: "es", label: "Español" },
  { value: "fr", label: "Français" },
  { value: "de", label: "Deutsch" },
  { value: "pt", label: "Português" },
  { value: "zh", label: "中文" }
];

const LOCAL_PREFIX = "iris.setting.";

function readLocalSettings(): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key || !key.startsWith(LOCAL_PREFIX)) continue;
      const raw = localStorage.getItem(key);
      if (raw == null) continue;
      try {
        result[key.slice(LOCAL_PREFIX.length)] = JSON.parse(raw);
      } catch {
        result[key.slice(LOCAL_PREFIX.length)] = raw;
      }
    }
  } catch {
    // localStorage can be unavailable in hardened environments.
  }
  return result;
}

function writeLocalSetting(key: string, value: unknown) {
  try {
    localStorage.setItem(`${LOCAL_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // Ignore storage failures; the main-process setting is the source of truth.
  }
}

const THEME_OPTIONS: { value: Theme; label: string; icon: React.ReactNode }[] = [
  { value: "light", label: "Light", icon: <Sun className="h-3.5 w-3.5" /> },
  { value: "dark", label: "Dark", icon: <Moon className="h-3.5 w-3.5" /> },
  { value: "system", label: "System", icon: <LayoutGrid className="h-3.5 w-3.5" /> }
];

function formatBytes(bytes: number | null): string {
  if (bytes == null) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}

/* -------------------------------------------------------------------------- */
/* Hotkeys reference                                                          */
/* -------------------------------------------------------------------------- */

const HOTKEY_GROUPS: { title: string; items: { keys: string[]; label: string }[] }[] = [
  {
    title: "Navigate",
    items: [
      { keys: ["Shift", "1"], label: "Go to Profiles" },
      { keys: ["Shift", "2"], label: "Create a new profile" },
      { keys: ["Shift", "3"], label: "Go to Settings" },
      { keys: ["Shift", "4"], label: "Go to Proxies & VPN" },
      { keys: ["Shift", "5"], label: "Go to Templates" },
      { keys: ["Shift", "6"], label: "Create a new template" }
    ]
  },
  {
    title: "Profile actions",
    items: [
      { keys: ["Alt", "Q"], label: "Open quick profile search" },
      { keys: ["Alt", "A"], label: "Toggle the tag filter" },
      { keys: ["Alt", "W"], label: "Launch selected profiles" },
      { keys: ["Alt", "E"], label: "Stop selected profiles" },
      { keys: ["Alt", "D"], label: "Delete selected profiles" },
      { keys: ["Alt", "R"], label: "Set proxy for selection" },
      { keys: ["Alt", "C"], label: "Set tags for selection" },
      { keys: ["Alt", "X"], label: "Export selected profiles" }
    ]
  },
  {
    title: "Lists & editing",
    items: [
      { keys: ["Ctrl", "F"], label: "Focus the search field" },
      { keys: ["Shift", "R"], label: "Refresh the current list" },
      { keys: ["Shift", "A"], label: "Select all rows" },
      { keys: ["Shift", "X"], label: "Archive selected profiles" },
      { keys: ["Shift", "Z"], label: "Restore selected from trash" },
      { keys: ["Shift", "C"], label: "Clone selected profiles" },
      { keys: ["Shift", "V"], label: "Move selection to a folder" },
      { keys: ["Shift", "L"], label: "Switch interface language" }
    ]
  }
];

function Keycap({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-6 min-w-6 items-center justify-center rounded border border-iris-border bg-iris-bg-inset px-1.5 font-mono text-[11px] font-medium text-iris-text-dim">
      {children}
    </kbd>
  );
}

/* -------------------------------------------------------------------------- */
/* Page                                                                       */
/* -------------------------------------------------------------------------- */

interface ListModalState {
  kind: "folder" | "tag";
  mode: "create" | "rename";
  id?: string;
  name: string;
  color: string;
}

export function Settings() {
  const { theme, setTheme, density, accent, setDensity, setAccent } = useTheme();
  const [activeTab, setActiveTab] = useState<SettingsTab>("account");
  const [settings, setSettings] = useState<Record<string, any>>(() => readLocalSettings());
  const [folders, setFolders] = useState<Folder[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [tagUsage, setTagUsage] = useState<Map<string, number>>(new Map());
  const [folderUsage, setFolderUsage] = useState<Map<string, number>>(new Map());

  const [dataDirectory, setDataDirectory] = useState("");
  const [appVersion, setAppVersion] = useState("0.1.0");
  const [healthCheck, setHealthCheck] = useState<{
    passed: boolean;
    message: string;
    capabilities: any;
  } | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [cacheBytes, setCacheBytes] = useState<number | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [workspaceEmail, setWorkspaceEmail] = useState("");
  const [workspaceLabel, setWorkspaceLabel] = useState("");

  const [listModal, setListModal] = useState<ListModalState | null>(null);
  const [listBusy, setListBusy] = useState(false);

  const compact = density === "compact";

  const loadData = async () => {
    const [settingsData, dataDir, health, version, folderList, tagList, activeProfiles, archivedProfiles] =
      await Promise.all([
        window.iris.settings.get().catch(() => ({})),
        window.iris.settings.getDataDirectory().catch(() => ""),
        window.iris.settings.getHealthCheck().catch(() => null),
        window.iris.getVersion().catch(() => "0.1.0"),
        window.iris.folders.list().catch(() => [] as Folder[]),
        window.iris.tags.list().catch(() => [] as Tag[]),
        window.iris.profiles.list(false).catch(() => []),
        window.iris.profiles.list(true).catch(() => [])
      ]);

    const merged = { ...readLocalSettings(), ...(settingsData || {}) };
    setSettings(merged);
    if (merged.theme === "light" || merged.theme === "dark" || merged.theme === "system") {
      setTheme(merged.theme);
    }
    setWorkspaceEmail(String(merged.workspaceEmail ?? ""));
    setWorkspaceLabel(String(merged.workspaceLabel ?? ""));
    setDataDirectory(dataDir);
    setHealthCheck(health);
    setAppVersion(version || "0.1.0");
    setFolders(folderList);
    setTags(tagList);

    const folderCounts = new Map<string, number>();
    for (const profile of [...activeProfiles, ...archivedProfiles]) {
      if (!profile.folder_id) continue;
      folderCounts.set(profile.folder_id, (folderCounts.get(profile.folder_id) ?? 0) + 1);
    }
    setFolderUsage(folderCounts);

    const usage = new Map<string, number>();
    for (const tag of tagList) {
      usage.set(tag.id, await window.iris.tags.getUsage(tag.id).catch(() => 0));
    }
    setTagUsage(usage);

    try {
      const estimate = await navigator.storage?.estimate?.();
      setCacheBytes(estimate?.usage ?? null);
    } catch {
      setCacheBytes(null);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    const language = String(settings.language || "en");
    document.documentElement.lang = language;
  }, [settings.language]);

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(null), 4000);
  };

  const updateSetting = async (key: string, value: unknown) => {
    setSettings((current) => ({ ...current, [key]: value }));
    writeLocalSetting(key, value);
    try {
      await window.iris.settings.set({ [key]: value });
      window.dispatchEvent(new CustomEvent("iris:settings-changed"));
    } catch {
      // The value remains persisted locally if the main process rejects it.
    }
  };

  const copyToClipboard = async (text: string, message = "Copied to clipboard.") => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      flash(message);
    } catch {
      flash("Could not copy to clipboard.");
    }
  };

  const openPath = (path: string) => {
    if (!path) return;
    window.open(toFileUrl(path), "_blank");
  };

  const refreshHealth = async () => {
    setHealthLoading(true);
    try {
      setHealthCheck(await window.iris.settings.getHealthCheck());
    } finally {
      setHealthLoading(false);
    }
  };

  const handleClearChromeData = async () => {
    if (!confirm("Clear all Chrome data caches? This will close all running profiles.")) return;
    await window.iris.settings.clearChromeData();
    try {
      const estimate = await navigator.storage?.estimate?.();
      setCacheBytes(estimate?.usage ?? null);
    } catch {
      setCacheBytes(null);
    }
    flash("Chrome data cleared.");
  };

  const handleResetOnboarding = async () => {
    if (!confirm("Reset onboarding? It will show again the next time IRIS starts.")) return;
    await window.iris.settings.setOnboardingCompleted(false);
    flash("Onboarding reset. Restart IRIS to run it again.");
  };

  const saveWorkspace = async () => {
    await updateSetting("workspaceEmail", workspaceEmail.trim());
    await updateSetting("workspaceLabel", workspaceLabel.trim());
    flash("Workspace details saved locally.");
  };

  /* ------------------------------ folders ------------------------------ */

  const openCreateList = (kind: "folder" | "tag") => {
    setListModal({
      kind,
      mode: "create",
      name: "",
      color: PALETTE[kind === "folder" ? 0 : 1]
    });
  };

  const openRenameList = (kind: "folder" | "tag", item: Folder | Tag) => {
    setListModal({
      kind,
      mode: "rename",
      id: item.id,
      name: item.name,
      color: item.color
    });
  };

  const handleSaveList = async () => {
    if (!listModal) return;
    const name = listModal.name.trim();
    if (!name) return;
    setListBusy(true);
    try {
      if (listModal.kind === "folder") {
        if (listModal.mode === "create") {
          await window.iris.folders.create({ name, color: listModal.color });
        } else if (listModal.id) {
          await window.iris.folders.update(listModal.id, { name, color: listModal.color });
        }
      } else if (listModal.mode === "create") {
        await window.iris.tags.create({ name, color: listModal.color });
      } else if (listModal.id) {
        await window.iris.tags.update(listModal.id, { name, color: listModal.color });
      }
      setListModal(null);
      await loadData();
      window.dispatchEvent(new CustomEvent("iris:data-changed"));
    } finally {
      setListBusy(false);
    }
  };

  const handleDeleteFolder = async (folder: Folder) => {
    if (!confirm(`Delete folder "${folder.name}"? Profiles stay but become ungrouped.`)) return;
    await window.iris.folders.delete(folder.id);
    await loadData();
    window.dispatchEvent(new CustomEvent("iris:data-changed"));
  };

  const handleMoveFolder = async (index: number, delta: number) => {
    const target = index + delta;
    if (target < 0 || target >= folders.length) return;
    const next = [...folders];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setFolders(next);
    await window.iris.folders.reorder(next.map((folder) => folder.id));
  };

  const handleToggleFolderAccess = async (folder: Folder) => {
    const nextValue = folder.allow_move_without_access ? 0 : 1;
    setFolders((current) =>
      current.map((item) =>
        item.id === folder.id ? { ...item, allow_move_without_access: nextValue } : item
      )
    );
    await window.iris.folders
      .update(folder.id, { allow_move_without_access: nextValue })
      .catch(() => undefined);
  };

  const handleDeleteTag = async (tag: Tag) => {
    if (!confirm(`Delete tag "${tag.name}"? It will be removed from all profiles.`)) return;
    await window.iris.tags.delete(tag.id);
    await loadData();
    window.dispatchEvent(new CustomEvent("iris:data-changed"));
  };

  const healthCapabilities = useMemo(() => {
    const capabilities = healthCheck?.capabilities;
    if (!capabilities) return [];
    return [
      ["Kernel-level spoofing", capabilities.kernelLevelSpoofing],
      ["WebGL spoofing", capabilities.webglSpoofing],
      ["Canvas spoofing", capabilities.canvasSpoofing],
      ["Audio spoofing", capabilities.audioSpoofing],
      ["Font spoofing", capabilities.fontSpoofing],
      ["WebRTC control", capabilities.webrtcControl]
    ] as [string, unknown][];
  }, [healthCheck]);

  return (
    <div className="iris-scroll h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-6xl px-5 pb-12 pt-4">
        <PageHeader
          eyebrow="Configuration"
          title="Settings"
          subtitle="Account, appearance, automation and workspace preferences."
        />

        <div className="mt-5 flex flex-col gap-5 md:flex-row">
          <aside className="md:w-56 md:shrink-0">
            <nav
              className="iris-scroll flex gap-1 overflow-x-auto md:flex-col md:overflow-visible"
              aria-label="Settings sections"
            >
              {TABS.map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group flex shrink-0 items-center gap-2.5 rounded-md px-3 py-2 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent",
                      active
                        ? "bg-iris-accent-soft font-medium text-iris-accent"
                        : "text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text"
                    )}
                  >
                    <span className={active ? "text-iris-accent" : "text-iris-text-muted"}>
                      {tab.icon}
                    </span>
                    <span className="flex flex-col">
                      <span>{tab.label}</span>
                      <span className="hidden text-[11px] font-normal text-iris-text-muted md:block">
                        {tab.hint}
                      </span>
                    </span>
                  </button>
                );
              })}
            </nav>

            <div className="mt-4 hidden rounded-lg border border-iris-border bg-iris-bg-inset px-3 py-2.5 md:block">
              <div className="flex items-center gap-2 text-[12px] font-medium text-iris-text">
                <Shield className="h-3.5 w-3.5 text-iris-success" />
                Local-first
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-iris-text-dim">
                Profiles, cookies and tokens stay on this machine. Nothing syncs to a cloud.
              </p>
            </div>
          </aside>

          <div className="min-w-0 flex-1 space-y-3">
            {notice && (
              <div className="rounded-md border border-iris-success/30 bg-iris-success-soft px-3 py-2 text-xs text-iris-success">
                {notice}
              </div>
            )}

            {/* ------------------------------ Account ------------------------------ */}
            {activeTab === "account" && (
              <>
                <SettingsSection
                  title="Workspace account"
                  description="A local workspace identity. Stored on this machine only."
                >
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Input
                      label="Workspace email"
                      type="email"
                      value={workspaceEmail}
                      onChange={(event) => setWorkspaceEmail(event.target.value)}
                      placeholder="you@team.com"
                    />
                    <Input
                      label="Workspace label"
                      value={workspaceLabel}
                      onChange={(event) => setWorkspaceLabel(event.target.value)}
                      placeholder="e.g. Growth team"
                    />
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <p className="text-[11px] text-iris-text-muted">
                      Used for display only. No account is created or verified.
                    </p>
                    <Button size="sm" onClick={saveWorkspace}>
                      Save details
                    </Button>
                  </div>
                </SettingsSection>

                <SettingsSection title="Preferences" description="Language and session behaviour.">
                  <SettingsRow title="Interface language" description="Applies across the app.">
                    <Select
                      value={settings.language || "en"}
                      onChange={(event) => updateSetting("language", event.target.value)}
                      options={LANGUAGE_OPTIONS}
                      className="w-40"
                    />
                  </SettingsRow>
                  <SettingsRow
                    title="Automatically sign out every 30 days"
                    description="End the local session after 30 days of inactivity."
                  >
                    <Toggle
                      checked={!!settings.autoSignOut30Days}
                      onChange={(event) => updateSetting("autoSignOut30Days", event.target.checked)}
                    />
                  </SettingsRow>
                </SettingsSection>
              </>
            )}

            {/* ---------------------------- Appearance ---------------------------- */}
            {activeTab === "appearance" && (
              <>
                <SettingsSection title="Theme" description="Light, dark or follow the system. Light is easier on bright rooms and low vision.">
                  <SettingsRow title="Appearance" description="Applies across the whole workspace immediately.">
                    <SegmentedControl
                      value={theme}
                      options={THEME_OPTIONS}
                      onChange={(value) => {
                        const next = value as Theme;
                        setTheme(next);
                        updateSetting("theme", next);
                      }}
                      ariaLabel="Theme"
                    />
                  </SettingsRow>
                </SettingsSection>

                <SettingsSection title="Workspace" description="Preview of the current palette.">
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { label: "Surface", className: "bg-iris-bg-base border-iris-border" },
                      { label: "Raised", className: "bg-iris-bg-raised border-iris-border" },
                      { label: "Accent", className: "bg-iris-accent-soft border-iris-accent/30" }
                    ].map((swatch) => (
                      <div
                        key={swatch.label}
                        className={cn("rounded-md border px-3 py-4 text-center text-[11px] text-iris-text-dim", swatch.className)}
                      >
                        {swatch.label}
                      </div>
                    ))}
                  </div>
                  <SettingsRow
                    title="Accent preset"
                    description="Recolours buttons, links, focus rings and highlights."
                  >
                    <div className="flex flex-wrap items-center justify-end gap-1.5" role="radiogroup" aria-label="Accent preset">
                      {ACCENT_PRESETS.map((preset) => {
                        const active = accent === preset.value;
                        return (
                          <button
                            key={preset.value}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            aria-label={preset.label}
                            title={preset.label}
                            onClick={() => {
                              setAccent(preset.value);
                              updateSetting("accent", preset.value);
                            }}
                            className={cn(
                              "grid h-6 w-6 place-items-center rounded-full border transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent",
                              active
                                ? "scale-110 border-transparent ring-2 ring-iris-accent ring-offset-2 ring-offset-iris-bg-raised"
                                : "border-black/10 hover:scale-105"
                            )}
                            style={{ backgroundColor: preset.color }}
                          >
                            {active && <span className="h-2 w-2 rounded-full bg-white" />}
                          </button>
                        );
                      })}
                    </div>
                  </SettingsRow>
                </SettingsSection>

                <SettingsSection title="Density" description="Control how much breathing room the workspace has.">
                  <SettingsRow
                    title="Compact density"
                    description="Tighter rows and spacing for large profile lists."
                  >
                    <Toggle
                      checked={compact}
                      onChange={(event) => {
                        const next = event.target.checked;
                        setDensity(next ? "compact" : "comfortable");
                        updateSetting("compactDensity", next);
                      }}
                    />
                  </SettingsRow>
                </SettingsSection>
              </>
            )}

            {/* ----------------------------- API tokens ---------------------------- */}
            {activeTab === "tokens" && <ApiTokensSection />}

            {/* ----------------------------- Additional ---------------------------- */}
            {activeTab === "additional" && (
              <>
                <SettingsSection
                  title="Data directory"
                  description="Where IRIS keeps profiles, cookies, caches and logs."
                >
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-[220px] flex-1">
                      <Input label="Data directory" value={dataDirectory} readOnly />
                    </div>
                    <Button variant="secondary" onClick={() => openPath(dataDirectory)}>
                      <FolderOpen className="h-4 w-4" />
                      Open
                    </Button>
                    <Button
                      variant="secondary"
                      onClick={() => copyToClipboard(dataDirectory, "Data directory copied.")}
                    >
                      <Copy className="h-4 w-4" />
                      Copy
                    </Button>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        openPath(`${dataDirectory.replace(/[\\/]+$/, "")}/logs`)
                      }
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      Open logs folder
                    </Button>
                    <span className="text-[11px] text-iris-text-muted">
                      Logs are written next to the database in the data directory.
                    </span>
                  </div>
                </SettingsSection>

                <SettingsSection title="Local cache" description="Browser caches created by running profiles.">
                  <SettingsRow
                    title="Cache size"
                    description="Estimated local storage used by the app on this machine."
                  >
                    <div className="flex items-center gap-2">
                      <Badge variant="outline">{formatBytes(cacheBytes)}</Badge>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                          try {
                            const estimate = await navigator.storage?.estimate?.();
                            setCacheBytes(estimate?.usage ?? null);
                          } catch {
                            setCacheBytes(null);
                          }
                        }}
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        Refresh
                      </Button>
                    </div>
                  </SettingsRow>
                  <SettingsRow
                    title="Clear Chrome data"
                    description="Deletes browser data directories. Profiles remain intact."
                  >
                    <Button variant="danger" size="sm" onClick={handleClearChromeData}>
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear
                    </Button>
                  </SettingsRow>
                </SettingsSection>

                <SettingsSection
                  title="Components health check"
                  description="Runtime capabilities reported by the browser engine."
                  actions={
                    <Button variant="secondary" size="sm" onClick={refreshHealth} disabled={healthLoading}>
                      <RefreshCw className={cn("h-3.5 w-3.5", healthLoading && "animate-spin")} />
                      Re-check
                    </Button>
                  }
                >
                  <div
                    className={cn(
                      "flex items-center gap-2 rounded-md border px-3 py-2 text-sm",
                      healthCheck?.passed
                        ? "border-iris-success/40 bg-iris-success-soft text-iris-success"
                        : "border-iris-danger/40 bg-iris-danger-soft text-iris-danger"
                    )}
                  >
                    {healthCheck?.passed ? (
                      <CheckCircle className="h-4 w-4" />
                    ) : (
                      <AlertCircle className="h-4 w-4" />
                    )}
                    {healthLoading ? "Running health check..." : healthCheck?.message || "Not checked yet"}
                  </div>
                  {healthCapabilities.length > 0 && (
                    <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
                      {healthCapabilities.map(([label, supported]) => (
                        <div key={label} className="flex items-center gap-2 text-iris-text-dim">
                          {supported ? (
                            <CheckCircle className="h-3.5 w-3.5 text-iris-success" />
                          ) : (
                            <AlertCircle className="h-3.5 w-3.5 text-iris-danger" />
                          )}
                          {label}
                        </div>
                      ))}
                    </div>
                  )}
                  {healthCheck?.capabilities?.userAgentSuffix && (
                    <div className="mt-2 text-xs text-iris-text-dim">
                      UA suffix:{" "}
                      <code className="text-iris-text">{healthCheck.capabilities.userAgentSuffix}</code>
                    </div>
                  )}
                </SettingsSection>

                <SettingsSection
                  title="Onboarding"
                  description="Replay the first-run walkthrough on the next launch."
                >
                  <SettingsRow title="Reset onboarding" description="Useful when setting up a new machine.">
                    <Button variant="secondary" size="sm" onClick={handleResetOnboarding}>
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset
                    </Button>
                  </SettingsRow>
                </SettingsSection>

                <SettingsSection title="Startup & engine" description="Launch behaviour and Chromium binary.">
                  <SettingsRow title="Start minimized" description="Launch IRIS minimized to the system tray.">
                    <Toggle
                      checked={!!settings.startMinimized}
                      onChange={(event) => updateSetting("startMinimized", event.target.checked)}
                    />
                  </SettingsRow>
                  <SettingsRow title="Launch at login" description="Start IRIS when you sign in.">
                    <Toggle
                      checked={!!settings.launchAtLogin}
                      onChange={(event) => updateSetting("launchAtLogin", event.target.checked)}
                    />
                  </SettingsRow>
                  <SettingsRow
                    title="Use patched engine"
                    description="Kernel-level spoofing from the patched Chromium binary."
                  >
                    <Toggle
                      checked={!!settings.usePatchedEngine}
                      onChange={(event) => updateSetting("usePatchedEngine", event.target.checked)}
                    />
                  </SettingsRow>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Select
                      label="Preferred binary"
                      value={settings.preferredBinary || "system"}
                      onChange={(event) => updateSetting("preferredBinary", event.target.value)}
                      options={[
                        { value: "system", label: "System Chromium" },
                        { value: "bundled", label: "Bundled Chromium" }
                      ]}
                    />
                    <Input
                      label="Custom Chromium path"
                      value={settings.customChromiumPath || ""}
                      onChange={(event) => updateSetting("customChromiumPath", event.target.value)}
                      placeholder="/path/to/chromium"
                    />
                  </div>
                  <div className="mt-3">
                    <Input
                      label="Default start URL"
                      value={settings.defaultStartUrl || ""}
                      onChange={(event) => updateSetting("defaultStartUrl", event.target.value)}
                      placeholder="https://example.com"
                    />
                  </div>
                </SettingsSection>
              </>
            )}

            {/* ------------------------------ Folders ------------------------------ */}
            {activeTab === "folders" && (
              <SettingsSection
                title="Folders"
                description="Organize profiles into groups. Drag profile cards onto folder tabs to move them."
                actions={
                  <Button size="sm" onClick={() => openCreateList("folder")}>
                    <Plus className="h-3.5 w-3.5" />
                    New folder
                  </Button>
                }
              >
                {folders.length === 0 ? (
                  <div className="rounded-md border border-dashed border-iris-border px-4 py-10 text-center">
                    <FolderIcon className="mx-auto mb-2 h-5 w-5 text-iris-text-muted" />
                    <p className="text-[13px] font-medium text-iris-text">No folders yet</p>
                    <p className="mt-0.5 text-xs text-iris-text-dim">
                      Create one to group and share profiles.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-md border border-iris-border">
                    <div className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-iris-border bg-iris-bg-inset px-3 py-2 text-[11px] uppercase tracking-[0.08em] text-iris-text-muted">
                      <span>Folder</span>
                      <span>Actions</span>
                    </div>
                    {folders.map((folder, index) => (
                      <div
                        key={folder.id}
                        className="border-b border-iris-border px-3 py-2.5 last:border-b-0 hover:bg-iris-bg-hover/50"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className="h-3 w-3 shrink-0 rounded-full"
                              style={{ backgroundColor: folder.color }}
                            />
                            <span className="truncate text-[13px] font-medium text-iris-text">
                              {folder.name}
                            </span>
                            <Badge variant="muted">{folderUsage.get(folder.id) ?? 0} profiles</Badge>
                          </div>
                          <div className="flex items-center gap-1">
                            <IconButton
                              label="Move up"
                              size="sm"
                              onClick={() => handleMoveFolder(index, -1)}
                              disabled={index === 0}
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </IconButton>
                            <IconButton
                              label="Move down"
                              size="sm"
                              onClick={() => handleMoveFolder(index, 1)}
                              disabled={index === folders.length - 1}
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </IconButton>
                            <IconButton
                              label={`Rename ${folder.name}`}
                              size="sm"
                              onClick={() => openRenameList("folder", folder)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </IconButton>
                            <IconButton
                              label={`Delete ${folder.name}`}
                              size="sm"
                              onClick={() => handleDeleteFolder(folder)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </IconButton>
                          </div>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-3">
                          <span className="text-[11px] text-iris-text-muted">
                            Allow members to move profiles out without folder access
                          </span>
                          <Toggle
                            checked={!!folder.allow_move_without_access}
                            onChange={() => handleToggleFolderAccess(folder)}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </SettingsSection>
            )}

            {/* ------------------------------- Tags -------------------------------- */}
            {activeTab === "tags" && (
              <SettingsSection
                title="Tags"
                description="Cross-folder labels for filtering and quick identification."
                actions={
                  <Button size="sm" onClick={() => openCreateList("tag")}>
                    <Plus className="h-3.5 w-3.5" />
                    New tag
                  </Button>
                }
              >
                <div className="mb-3 flex items-start gap-2 rounded-md border border-iris-border bg-iris-bg-inset px-3 py-2">
                  <Pin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-iris-text-muted" />
                  <p className="text-[11px] leading-relaxed text-iris-text-dim">
                    Pin a tag on a profile to mark its primary identity. Pinned tags appear first in
                    filters and on profile cards. Only one tag can be pinned per profile.
                  </p>
                </div>
                {tags.length === 0 ? (
                  <div className="rounded-md border border-dashed border-iris-border px-4 py-10 text-center">
                    <TagIcon className="mx-auto mb-2 h-5 w-5 text-iris-text-muted" />
                    <p className="text-[13px] font-medium text-iris-text">No tags yet</p>
                    <p className="mt-0.5 text-xs text-iris-text-dim">
                      Create one to categorize profiles.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-hidden rounded-md border border-iris-border">
                    <div className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-iris-border bg-iris-bg-inset px-3 py-2 text-[11px] uppercase tracking-[0.08em] text-iris-text-muted">
                      <span>Tag</span>
                      <span>Actions</span>
                    </div>
                    {tags.map((tag) => (
                      <div
                        key={tag.id}
                        className="flex flex-wrap items-center justify-between gap-3 border-b border-iris-border px-3 py-2.5 last:border-b-0 hover:bg-iris-bg-hover/50"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-3 w-3 shrink-0 rounded-full"
                            style={{ backgroundColor: tag.color }}
                          />
                          <span className="truncate text-[13px] font-medium text-iris-text">
                            {tag.name}
                          </span>
                          <Badge variant="muted">{tagUsage.get(tag.id) ?? 0} profiles</Badge>
                        </div>
                        <div className="flex items-center gap-1">
                          <IconButton
                            label={`Rename ${tag.name}`}
                            size="sm"
                            onClick={() => openRenameList("tag", tag)}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </IconButton>
                          <IconButton
                            label={`Delete ${tag.name}`}
                            size="sm"
                            onClick={() => handleDeleteTag(tag)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </IconButton>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </SettingsSection>
            )}

            {/* ------------------------------ Hotkeys ------------------------------ */}
            {activeTab === "hotkeys" && (
              <>
                <SettingsSection
                  title="Keyboard shortcuts"
                  description="Global Octo-compatible hotkeys. They work from any page unless you are typing."
                >
                  <div className="space-y-5">
                    {HOTKEY_GROUPS.map((group) => (
                      <div key={group.title}>
                        <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-iris-text-muted">
                          {group.title}
                        </h3>
                        <div className="overflow-hidden rounded-md border border-iris-border">
                          {group.items.map((item) => (
                            <div
                              key={item.label}
                              className="flex items-center justify-between gap-3 border-b border-iris-border px-3 py-2 last:border-b-0"
                            >
                              <span className="text-[13px] text-iris-text">{item.label}</span>
                              <span className="flex shrink-0 items-center gap-1">
                                {item.keys.map((key) => (
                                  <Keycap key={key}>{key}</Keycap>
                                ))}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </SettingsSection>
                <div className="flex items-start gap-2 rounded-md border border-iris-border bg-iris-bg-raised px-3 py-2.5 text-[11px] leading-relaxed text-iris-text-dim">
                  <Keyboard className="mt-0.5 h-3.5 w-3.5 shrink-0 text-iris-text-muted" />
                  On macOS, Ctrl shortcuts use Cmd. Alt shortcuts stay the same.
                </div>
              </>
            )}

            {/* -------------------------------- About ------------------------------ */}
            {activeTab === "about" && (
              <>
                <SettingsSection title="About IRIS">
                  <div className="flex items-center gap-4">
                    <div className="grid h-16 w-16 place-items-center rounded-lg border border-iris-border bg-iris-bg-inset">
                      <Logo size={38} />
                    </div>
                    <div>
                      <h2 className="text-xl font-semibold text-iris-text">IRIS Browser</h2>
                      <p className="text-sm text-iris-text-dim">Version {appVersion}</p>
                      <p className="mt-1 text-xs text-iris-text-muted">
                        Anti-detect browser · local-first · on-device
                      </p>
                    </div>
                  </div>
                  <div className="mt-4 grid gap-2 sm:grid-cols-2">
                    {[
                      "Unique, coherent fingerprints",
                      "Proxy support with authentication",
                      "Portable profile bundles (.iris)",
                      "Local automation API"
                    ].map((feature) => (
                      <div key={feature} className="flex items-center gap-2 text-xs text-iris-text-dim">
                        <CheckCircle className="h-3.5 w-3.5 shrink-0 text-iris-success" />
                        {feature}
                      </div>
                    ))}
                  </div>
                </SettingsSection>

                <SettingsSection title="Local-first" description="How IRIS handles your data.">
                  <div className="flex items-start gap-2 rounded-md border border-iris-border bg-iris-bg-inset px-3 py-2.5">
                    <Database className="mt-0.5 h-4 w-4 shrink-0 text-iris-text-muted" />
                    <p className="text-xs leading-relaxed text-iris-text-dim">
                      Profiles, cookies, proxies, tokens and logs live in the local data directory.
                      IRIS never uploads them. Back up the directory to move a workspace to another
                      machine.
                    </p>
                  </div>
                </SettingsSection>

                <SettingsSection title="Resources" description="Documentation and API reference.">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        window.open("https://github.com/your-repo/iris-browser#readme", "_blank")
                      }
                    >
                      <Info className="h-3.5 w-3.5" />
                      Documentation
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        window.open(
                          "https://github.com/your-repo/iris-browser/blob/main/docs/API.md",
                          "_blank"
                        )
                      }
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      API reference
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() =>
                        window.open("https://github.com/your-repo/iris-browser", "_blank")
                      }
                    >
                      <Shield className="h-3.5 w-3.5" />
                      Project repository
                    </Button>
                  </div>
                </SettingsSection>

                <SettingsSection title="Disclaimer">
                  <p className="text-xs leading-relaxed text-iris-text-dim">
                    IRIS simulates browser fingerprints for testing, research and multi-account work.
                    It is not affiliated with any website or browser vendor. Use it responsibly and
                    follow the terms of the sites you access. Provided as-is, without warranty.
                  </p>
                </SettingsSection>
              </>
            )}
          </div>
        </div>
      </div>

      <Modal
        isOpen={!!listModal}
        onClose={() => setListModal(null)}
        title={
          listModal
            ? `${listModal.mode === "create" ? "New" : "Edit"} ${listModal.kind}`
            : "Edit"
        }
        description={
          listModal?.kind === "folder"
            ? "Folders group profiles and can be shared with teammates."
            : "Tags label profiles across folders."
        }
        size="sm"
      >
        {listModal && (
          <div className="space-y-4">
            <Input
              label={listModal.kind === "folder" ? "Folder name" : "Tag name"}
              value={listModal.name}
              onChange={(event) =>
                setListModal((current) => (current ? { ...current, name: event.target.value } : current))
              }
              autoFocus
            />
            <ColorPicker
              value={listModal.color}
              onChange={(color) =>
                setListModal((current) => (current ? { ...current, color } : current))
              }
            />
            <div className="flex justify-end gap-2 border-t border-iris-border pt-3">
              <Button variant="secondary" onClick={() => setListModal(null)}>
                Cancel
              </Button>
              <Button onClick={handleSaveList} disabled={listBusy || !listModal.name.trim()}>
                {listBusy ? "Saving..." : listModal.mode === "create" ? "Create" : "Save"}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
