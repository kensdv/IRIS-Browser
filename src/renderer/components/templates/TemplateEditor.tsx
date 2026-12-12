import React, { useEffect, useMemo, useState } from "react";
import {
  Briefcase,
  Building2,
  Cpu,
  Fingerprint as FingerprintIcon,
  Folder as FolderIcon,
  Gamepad2,
  Globe,
  LayoutTemplate,
  Mail,
  Plus,
  Search,
  Shield,
  ShoppingCart,
  Sparkles,
  Tag as TagIcon,
  Trash2,
  User,
  Zap
} from "lucide-react";
import {
  Badge,
  Button,
  IconButton,
  Input,
  Modal,
  Select,
  Textarea,
  Toggle
} from "../ui";
import { cn } from "../../lib/utils";
import type {
  CreateTemplate,
  Extension,
  Fingerprint,
  FingerprintPreset,
  Folder,
  Proxy,
  Tag,
  Template
} from "../../../shared/ipc";

/* -------------------------------------------------------------------------- */
/* Shared helpers                                                             */
/* -------------------------------------------------------------------------- */

type IconComponent = React.ComponentType<{ className?: string }>;

const ICON_COMPONENTS: Record<string, IconComponent> = {
  template: LayoutTemplate,
  globe: Globe,
  cart: ShoppingCart,
  shield: Shield,
  user: User,
  briefcase: Briefcase,
  gamepad: Gamepad2,
  mail: Mail,
  search: Search,
  building: Building2,
  sparkles: Sparkles,
  fingerprint: FingerprintIcon,
  cpu: Cpu,
  zap: Zap,
  tag: TagIcon,
  folder: FolderIcon
};

export const TEMPLATE_ICONS: { id: string; icon: React.ReactNode }[] = Object.entries(ICON_COMPONENTS).map(
  ([id, Icon]) => ({ id, icon: <Icon className="h-4 w-4" /> })
);

export function TemplateIcon({ name, className }: { name?: string; className?: string }) {
  const Icon = (name && ICON_COMPONENTS[name]) || LayoutTemplate;
  return <Icon className={className} />;
}

export function parseJson<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    const parsed = JSON.parse(raw);
    return (parsed ?? fallback) as T;
  } catch {
    return fallback;
  }
}

export function parseStringArray(raw: string | undefined | null): string[] {
  const parsed = parseJson<unknown>(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed.filter((value): value is string => typeof value === "string");
}

export interface BookmarkEntry {
  name: string;
  url: string;
}

export function parseBookmarks(raw: string | undefined | null): BookmarkEntry[] {
  const parsed = parseJson<unknown>(raw, []);
  if (!Array.isArray(parsed)) return [];
  return parsed
    .map((entry) => {
      if (typeof entry === "string") return { name: "", url: entry };
      if (entry && typeof entry === "object") {
        const record = entry as Record<string, unknown>;
        return {
          name: typeof record.name === "string" ? record.name : "",
          url: typeof record.url === "string" ? record.url : ""
        };
      }
      return { name: "", url: "" };
    })
    .filter((entry) => entry.url || entry.name);
}

export interface TemplateStorage {
  cookies: boolean;
  passwords: boolean;
  extensions: boolean;
  localStorage: boolean;
  history: boolean;
  bookmarks: boolean;
  serviceWorkers: boolean;
}

export const DEFAULT_STORAGE: TemplateStorage = {
  cookies: true,
  passwords: true,
  extensions: true,
  localStorage: true,
  history: true,
  bookmarks: true,
  serviceWorkers: true
};

export function parseStorage(raw: string | undefined | null): TemplateStorage {
  return { ...DEFAULT_STORAGE, ...parseJson<Partial<TemplateStorage>>(raw, {}) };
}

/** Overrides stored inside `fingerprint_json`, including editor-only extras. */
export interface TemplateFingerprintOverrides extends Partial<Fingerprint> {
  namePattern?: string;
  hardwareNoise?: boolean;
  geolocation?: { latitude: number; longitude: number };
  [key: string]: unknown;
}

export function parseFingerprintOverrides(raw: string | undefined | null): TemplateFingerprintOverrides {
  return parseJson<TemplateFingerprintOverrides>(raw, {});
}

export function mergeFingerprint(base: Fingerprint, overrides: TemplateFingerprintOverrides): Fingerprint {
  const result = JSON.parse(JSON.stringify(base)) as Fingerprint;
  const { namePattern: _namePattern, hardwareNoise, ...rest } = overrides;
  const source = rest as Record<string, any>;

  for (const key of [
    "userAgent",
    "platform",
    "appVersion",
    "vendor",
    "language",
    "languages",
    "timezone",
    "locale",
    "webrtcMode"
  ]) {
    if (source[key] !== undefined && source[key] !== null && source[key] !== "") {
      (result as unknown as Record<string, unknown>)[key] = source[key];
    }
  }

  if (source.screen && typeof source.screen === "object") {
    result.screen = { ...result.screen, ...source.screen };
  }
  if (source.hardware && typeof source.hardware === "object") {
    result.hardware = { ...result.hardware, ...source.hardware };
  }
  if (source.webgl && typeof source.webgl === "object") {
    result.webgl = { ...result.webgl, ...source.webgl };
  }
  if (source.mediaDevices && typeof source.mediaDevices === "object") {
    result.mediaDevices = { ...result.mediaDevices, ...source.mediaDevices };
  }
  if (source.geolocation && typeof source.geolocation === "object") {
    (result as unknown as Record<string, unknown>).geolocation = source.geolocation;
  }
  if (hardwareNoise === false) {
    result.canvasNoiseSeed = 0;
    result.audioNoiseSeed = 0;
  }

  return result;
}

export function summarizeFixed(template: Template): string[] {
  const fp = parseFingerprintOverrides(template.fingerprint_json);
  const parts: string[] = [];

  if (template.os) parts.push(template.os);
  if (fp.userAgent) parts.push("UA");
  if (fp.screen) parts.push(`${fp.screen.width}×${fp.screen.height}`);
  else if (template.screen) parts.push(template.screen);
  if (fp.languages?.length) parts.push(fp.languages[0]);
  else if (fp.language) parts.push(fp.language);
  if (fp.timezone) parts.push(fp.timezone);
  if (fp.hardware) parts.push("CPU/RAM");
  if (fp.webgl) parts.push("GPU");
  if (fp.webrtcMode) parts.push(`WebRTC:${fp.webrtcMode}`);
  if (template.disable_images_kb !== undefined && template.disable_images_kb !== null) {
    parts.push(`IMG ${template.disable_images_kb}KB`);
  }
  if (template.dns) parts.push("DNS");

  return parts;
}

export async function hashPassword(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/* -------------------------------------------------------------------------- */
/* Form state                                                                 */
/* -------------------------------------------------------------------------- */

interface TemplateFormState {
  name: string;
  note: string;
  icon: string;
  namePattern: string;
  folderId: string;
  tagIds: string[];
  proxyIds: string[];
  startUrls: string[];
  bookmarks: BookmarkEntry[];
  storage: TemplateStorage;

  fingerprintMode: "preset" | "random";
  fingerprintPresetId: string;
  os: string;
  osVersion: string;
  screen: string;
  uaMode: "random" | "static";
  userAgent: string;
  languages: string;
  timezone: string;
  geolocation: string;
  webrtc: "" | "proxy" | "disabled" | "real";
  cpu: string;
  ram: string;
  gpuVendor: string;
  gpuRenderer: string;
  hardwareNoise: boolean;
  audioInput: string;
  audioOutput: string;
  videoInput: string;

  dns: string;
  flags: string;
  disableImagesKb: string;
  localCache: boolean;
  protectApiDelete: boolean;

  password: string;
  clearPassword: boolean;

  extensionIds: string[];
}

const EMPTY_FORM: TemplateFormState = {
  name: "",
  note: "",
  icon: "template",
  namePattern: "",
  folderId: "",
  tagIds: [],
  proxyIds: [],
  startUrls: [""],
  bookmarks: [],
  storage: DEFAULT_STORAGE,

  fingerprintMode: "random",
  fingerprintPresetId: "",
  os: "",
  osVersion: "",
  screen: "",
  uaMode: "random",
  userAgent: "",
  languages: "",
  timezone: "",
  geolocation: "",
  webrtc: "",
  cpu: "",
  ram: "",
  gpuVendor: "",
  gpuRenderer: "",
  hardwareNoise: true,
  audioInput: "",
  audioOutput: "",
  videoInput: "",

  dns: "",
  flags: "",
  disableImagesKb: "10",
  localCache: true,
  protectApiDelete: false,

  password: "",
  clearPassword: false,

  extensionIds: []
};

function formFromTemplate(template: Template | null): TemplateFormState {
  if (!template) return { ...EMPTY_FORM, storage: { ...DEFAULT_STORAGE }, startUrls: [""] };
  const fp = parseFingerprintOverrides(template.fingerprint_json);
  const geo = fp.geolocation;
  return {
    name: template.name || "",
    note: template.note || "",
    icon: template.icon || "template",
    namePattern: typeof fp.namePattern === "string" ? fp.namePattern : "",
    folderId: template.folder_id || "",
    tagIds: parseStringArray(template.tag_ids_json),
    proxyIds: parseStringArray(template.proxy_ids_json).length
      ? parseStringArray(template.proxy_ids_json)
      : template.proxy_id
        ? [template.proxy_id]
        : [],
    startUrls: (() => {
      const urls = parseStringArray(template.start_urls_json);
      return urls.length ? urls : [""];
    })(),
    bookmarks: parseBookmarks(template.bookmarks_json),
    storage: parseStorage(template.storage_json),

    fingerprintMode: template.fingerprint_mode === "preset" ? "preset" : "random",
    fingerprintPresetId: template.fingerprint_preset_id || "",
    os: template.os || "",
    osVersion: template.os_version || "",
    screen: template.screen || (fp.screen ? `${fp.screen.width}x${fp.screen.height}` : ""),
    uaMode: fp.userAgent ? "static" : "random",
    userAgent: fp.userAgent || "",
    languages: Array.isArray(fp.languages) ? fp.languages.join(", ") : fp.language || "",
    timezone: fp.timezone || "",
    geolocation: geo ? `${geo.latitude}, ${geo.longitude}` : "",
    webrtc: (fp.webrtcMode as TemplateFormState["webrtc"]) || "",
    cpu: fp.hardware?.hardwareConcurrency !== undefined ? String(fp.hardware.hardwareConcurrency) : "",
    ram: fp.hardware?.deviceMemory !== undefined ? String(fp.hardware.deviceMemory) : "",
    gpuVendor: fp.webgl?.vendor || "",
    gpuRenderer: fp.webgl?.renderer || "",
    hardwareNoise: fp.hardwareNoise !== false,
    audioInput: fp.mediaDevices?.audioInput !== undefined ? String(fp.mediaDevices.audioInput) : "",
    audioOutput: fp.mediaDevices?.audioOutput !== undefined ? String(fp.mediaDevices.audioOutput) : "",
    videoInput: fp.mediaDevices?.videoInput !== undefined ? String(fp.mediaDevices.videoInput) : "",

    dns: template.dns || "",
    flags: template.flags || "",
    disableImagesKb:
      template.disable_images_kb !== undefined && template.disable_images_kb !== null
        ? String(template.disable_images_kb)
        : "10",
    localCache: (template.local_cache ?? 1) === 1,
    protectApiDelete: (template.protect_api_delete ?? 0) === 1,

    password: "",
    clearPassword: false,

    extensionIds: parseStringArray(template.extensions_json)
  };
}

function parseNumber(value: string): number | undefined {
  if (!value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseScreen(value: string): { width: number; height: number } | undefined {
  const match = /^\s*(\d+)\s*[x×]\s*(\d+)\s*$/i.exec(value);
  if (!match) return undefined;
  return { width: Number(match[1]), height: Number(match[2]) };
}

function osToPlatform(os: string): string | undefined {
  switch (os) {
    case "Windows":
      return "Win32";
    case "macOS":
      return "MacIntel";
    case "Linux":
      return "Linux x86_64";
    default:
      return undefined;
  }
}

function buildFingerprintJson(form: TemplateFormState): string | undefined {
  const fp: TemplateFingerprintOverrides = {};

  const platform = osToPlatform(form.os);
  if (platform) fp.platform = platform;

  if (form.uaMode === "static" && form.userAgent.trim()) {
    fp.userAgent = form.userAgent.trim();
  }

  if (form.languages.trim()) {
    const languages = form.languages
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (languages.length) {
      fp.languages = languages;
      fp.language = languages[0];
    }
  }

  if (form.timezone.trim()) fp.timezone = form.timezone.trim();

  const screen = parseScreen(form.screen);
  if (screen) {
    fp.screen = {
      width: screen.width,
      height: screen.height,
      availWidth: screen.width,
      availHeight: screen.height,
      colorDepth: 24,
      pixelRatio: form.os === "macOS" ? 2 : 1
    };
  }

  if (form.geolocation.trim()) {
    const [lat, lng] = form.geolocation.split(",").map((part) => Number(part.trim()));
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      fp.geolocation = { latitude: lat, longitude: lng };
    }
  }

  if (form.webrtc) fp.webrtcMode = form.webrtc;

  const cpu = parseNumber(form.cpu);
  const ram = parseNumber(form.ram);
  if (cpu !== undefined || ram !== undefined) {
    fp.hardware = {
      ...(cpu !== undefined ? { hardwareConcurrency: cpu } : {}),
      ...(ram !== undefined ? { deviceMemory: ram } : {})
    } as Fingerprint["hardware"];
  }

  if (form.gpuVendor.trim() || form.gpuRenderer.trim()) {
    fp.webgl = {
      vendor: form.gpuVendor.trim(),
      renderer: form.gpuRenderer.trim()
    };
  }

  if (!form.hardwareNoise) fp.hardwareNoise = false;

  const audioInput = parseNumber(form.audioInput);
  const audioOutput = parseNumber(form.audioOutput);
  const videoInput = parseNumber(form.videoInput);
  if (audioInput !== undefined || audioOutput !== undefined || videoInput !== undefined) {
    fp.mediaDevices = {
      ...(audioInput !== undefined ? { audioInput } : {}),
      ...(audioOutput !== undefined ? { audioOutput } : {}),
      ...(videoInput !== undefined ? { videoInput } : {})
    } as Fingerprint["mediaDevices"];
  }

  if (form.namePattern.trim()) fp.namePattern = form.namePattern.trim();

  return Object.keys(fp).length ? JSON.stringify(fp) : undefined;
}

/* -------------------------------------------------------------------------- */
/* Small UI pieces                                                            */
/* -------------------------------------------------------------------------- */

function FormSection({
  title,
  description,
  children
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-iris-border bg-iris-bg-base/40 p-3.5">
      <div className="mb-3">
        <h3 className="text-[13px] font-semibold text-iris-text">{title}</h3>
        {description && <p className="mt-0.5 text-[11px] text-iris-text-muted">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function ChipToggle({
  selected,
  onClick,
  children
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold",
        selected
          ? "border-iris-accent bg-iris-accent-soft text-iris-text"
          : "border-iris-border bg-iris-bg-inset text-iris-text-dim hover:border-iris-border-light hover:text-iris-text"
      )}
    >
      {children}
    </button>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-t border-iris-border/60 py-2 first:border-t-0 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <div className="text-[12px] font-medium text-iris-text">{label}</div>
        {description && <p className="text-[11px] text-iris-text-muted">{description}</p>}
      </div>
      <Toggle checked={checked} onChange={(event) => onChange(event.target.checked)} />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Editor                                                                     */
/* -------------------------------------------------------------------------- */

type EditorTab = "general" | "fingerprint" | "storage" | "additional" | "security" | "extensions";

const EDITOR_TABS: { id: EditorTab; label: string }[] = [
  { id: "general", label: "General" },
  { id: "fingerprint", label: "Fingerprint" },
  { id: "storage", label: "Storage" },
  { id: "additional", label: "Additional" },
  { id: "security", label: "Security" },
  { id: "extensions", label: "Extensions" }
];

export interface TemplateEditorProps {
  isOpen: boolean;
  template: Template | null;
  folders: Folder[];
  tags: Tag[];
  proxies: Proxy[];
  presets: FingerprintPreset[];
  extensions: Extension[];
  onClose: () => void;
  onSaved: (template: Template) => void;
}

export function TemplateEditor({
  isOpen,
  template,
  folders,
  tags,
  proxies,
  presets,
  extensions,
  onClose,
  onSaved
}: TemplateEditorProps) {
  const [tab, setTab] = useState<EditorTab>("general");
  const [form, setForm] = useState<TemplateFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setForm(formFromTemplate(template));
      setTab("general");
      setError(null);
      setSaving(false);
    }
  }, [isOpen, template]);

  const isEditing = Boolean(template);
  const hasExistingPassword = Boolean(template?.password_hash);

  const update = <K extends keyof TemplateFormState>(key: K, value: TemplateFormState[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const toggleTag = (tagId: string) => {
    update(
      "tagIds",
      form.tagIds.includes(tagId) ? form.tagIds.filter((id) => id !== tagId) : [...form.tagIds, tagId]
    );
  };

  const toggleProxy = (proxyId: string) => {
    update(
      "proxyIds",
      form.proxyIds.includes(proxyId)
        ? form.proxyIds.filter((id) => id !== proxyId)
        : [...form.proxyIds, proxyId]
    );
  };

  const toggleExtension = (extensionId: string) => {
    update(
      "extensionIds",
      form.extensionIds.includes(extensionId)
        ? form.extensionIds.filter((id) => id !== extensionId)
        : [...form.extensionIds, extensionId]
    );
  };

  const proxyOptions = useMemo(
    () =>
      proxies.map((proxy) => ({
        ...proxy,
        subtitle: `${proxy.kind === "vpn" ? "VPN" : proxy.type.toUpperCase()} · ${proxy.host}:${proxy.port}`
      })),
    [proxies]
  );

  const handleSave = async () => {
    if (!form.name.trim()) {
      setError("Template name is required.");
      setTab("general");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const startUrls = form.startUrls.map((url) => url.trim()).filter(Boolean);
      const bookmarks = form.bookmarks
        .map((entry) => ({ name: entry.name.trim(), url: entry.url.trim() }))
        .filter((entry) => entry.url || entry.name);

      const payload: CreateTemplate = {
        name: form.name.trim(),
        note: form.note.trim() || undefined,
        icon: form.icon || undefined,
        os: form.os || undefined,
        os_version: form.osVersion.trim() || undefined,
        screen: form.screen.trim() || undefined,
        fingerprint_mode: form.fingerprintMode,
        fingerprint_preset_id:
          form.fingerprintMode === "preset" ? form.fingerprintPresetId || undefined : undefined,
        fingerprint_json: buildFingerprintJson(form),
        proxy_id: form.proxyIds[0] || undefined,
        proxy_ids_json: form.proxyIds.length ? JSON.stringify(form.proxyIds) : undefined,
        folder_id: form.folderId || undefined,
        tag_ids_json: form.tagIds.length ? JSON.stringify(form.tagIds) : undefined,
        start_urls_json: startUrls.length ? JSON.stringify(startUrls) : undefined,
        bookmarks_json: bookmarks.length ? JSON.stringify(bookmarks) : undefined,
        storage_json: JSON.stringify(form.storage),
        dns: form.dns.trim() || undefined,
        flags: form.flags.trim() || undefined,
        disable_images_kb: parseNumber(form.disableImagesKb),
        local_cache: form.localCache ? 1 : 0,
        protect_api_delete: form.protectApiDelete ? 1 : 0,
        extensions_json: form.extensionIds.length ? JSON.stringify(form.extensionIds) : undefined
      };

      if (form.clearPassword) {
        payload.password_hash = undefined;
      } else if (form.password) {
        payload.password_hash = await hashPassword(form.password);
      } else if (!isEditing) {
        payload.password_hash = undefined;
      }

      let saved: Template | undefined;
      if (isEditing && template) {
        saved = await window.iris.templates.update(template.id, payload);
      } else {
        saved = await window.iris.templates.create(payload);
      }
      if (saved) {
        onSaved(saved);
        onClose();
      }
    } catch (saveError) {
      setError((saveError as Error).message || "Could not save template.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEditing ? "Edit template" : "Create template"}
      description="Profiles created from this template inherit these settings. Leave a fingerprint field blank to randomize it."
      size="xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1 border-b border-iris-border">
          {EDITOR_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              aria-pressed={tab === item.id}
              className={cn(
                "rounded-t-md border-b-2 px-3 py-2 text-[12px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold",
                tab === item.id
                  ? "border-iris-accent text-iris-text"
                  : "border-transparent text-iris-text-dim hover:bg-iris-bg-hover hover:text-iris-text"
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {tab === "general" && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Template name *"
                value={form.name}
                onChange={(event) => update("name", event.target.value)}
                placeholder="e.g. US E-commerce"
                autoFocus
              />
              <Input
                label="Profile name pattern"
                value={form.namePattern}
                onChange={(event) => update("namePattern", event.target.value)}
                placeholder="e.g. FB-{n}"
                title="Use {n} for numbering. Falls back to the template name."
              />
            </div>

            <div>
              <div className="mb-1.5 text-xs font-medium text-iris-text-dim">Icon</div>
              <div className="flex flex-wrap gap-1.5">
                {TEMPLATE_ICONS.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    aria-label={item.id}
                    aria-pressed={form.icon === item.id}
                    onClick={() => update("icon", item.id)}
                    className={cn(
                      "grid h-8 w-8 place-items-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold",
                      form.icon === item.id
                        ? "border-iris-accent bg-iris-accent-soft text-iris-text"
                        : "border-iris-border bg-iris-bg-inset text-iris-text-dim hover:text-iris-text"
                    )}
                  >
                    {item.icon}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                label="Folder"
                value={form.folderId}
                onChange={(event) => update("folderId", event.target.value)}
                options={[
                  { value: "", label: "Ungrouped" },
                  ...folders.map((folder) => ({ value: folder.id, label: folder.name }))
                ]}
              />
              <div>
                <div className="mb-1.5 text-xs font-medium text-iris-text-dim">Tags</div>
                <div className="flex flex-wrap gap-1.5">
                  {tags.length === 0 ? (
                    <span className="text-[11px] text-iris-text-muted">No tags yet.</span>
                  ) : (
                    tags.map((tag) => (
                      <ChipToggle
                        key={tag.id}
                        selected={form.tagIds.includes(tag.id)}
                        onClick={() => toggleTag(tag.id)}
                      >
                        <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: tag.color }} />
                        {tag.name}
                      </ChipToggle>
                    ))
                  )}
                </div>
              </div>
            </div>

            <FormSection
              title="Proxies / VPNs"
              description="Pick one or more. A profile created from this template gets one at random."
            >
              {proxyOptions.length === 0 ? (
                <p className="text-[11px] text-iris-text-muted">No proxies configured.</p>
              ) : (
                <div className="grid max-h-40 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
                  {proxyOptions.map((proxy) => (
                    <label
                      key={proxy.id}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-[11px] transition-colors",
                        form.proxyIds.includes(proxy.id)
                          ? "border-iris-accent bg-iris-accent-soft/60"
                          : "border-iris-border bg-iris-bg-raised hover:border-iris-border-light"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={form.proxyIds.includes(proxy.id)}
                        onChange={() => toggleProxy(proxy.id)}
                        className="h-3.5 w-3.5 shrink-0 accent-iris-accent"
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-iris-text">{proxy.label}</span>
                        <span className="block truncate text-iris-text-muted">{proxy.subtitle}</span>
                      </span>
                    </label>
                  ))}
                </div>
              )}
              {form.proxyIds.length > 1 && (
                <p className="mt-2 text-[11px] text-iris-text-muted">
                  {form.proxyIds.length} selected · randomized per profile
                </p>
              )}
            </FormSection>

            <FormSection title="Start pages" description="Opened when a profile launches.">
              <div className="space-y-1.5">
                {form.startUrls.map((url, index) => (
                  <div key={index} className="flex items-center gap-1.5">
                    <Input
                      value={url}
                      onChange={(event) => {
                        const next = [...form.startUrls];
                        next[index] = event.target.value;
                        update("startUrls", next);
                      }}
                      placeholder="https://example.com"
                    />
                    <IconButton
                      label="Remove start page"
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        update(
                          "startUrls",
                          form.startUrls.length === 1
                            ? [""]
                            : form.startUrls.filter((_, itemIndex) => itemIndex !== index)
                        )
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconButton>
                  </div>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => update("startUrls", [...form.startUrls, ""])}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add start page
                </Button>
              </div>
            </FormSection>

            <FormSection title="Bookmarks" description="Added to each new profile's bookmarks.">
              <div className="space-y-1.5">
                {form.bookmarks.length === 0 && (
                  <p className="text-[11px] text-iris-text-muted">No bookmarks.</p>
                )}
                {form.bookmarks.map((bookmark, index) => (
                  <div key={index} className="flex items-center gap-1.5">
                    <Input
                      value={bookmark.name}
                      onChange={(event) => {
                        const next = [...form.bookmarks];
                        next[index] = { ...next[index], name: event.target.value };
                        update("bookmarks", next);
                      }}
                      placeholder="Name"
                      className="max-w-[35%]"
                    />
                    <Input
                      value={bookmark.url}
                      onChange={(event) => {
                        const next = [...form.bookmarks];
                        next[index] = { ...next[index], url: event.target.value };
                        update("bookmarks", next);
                      }}
                      placeholder="https://example.com"
                    />
                    <IconButton
                      label="Remove bookmark"
                      size="sm"
                      variant="danger"
                      onClick={() =>
                        update(
                          "bookmarks",
                          form.bookmarks.filter((_, itemIndex) => itemIndex !== index)
                        )
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </IconButton>
                  </div>
                ))}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => update("bookmarks", [...form.bookmarks, { name: "", url: "" }])}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add bookmark
                </Button>
              </div>
            </FormSection>

            <FormSection title="Storage" description="What a new profile starts with.">
              <div className="grid gap-x-6 sm:grid-cols-2">
                {(
                  [
                    ["cookies", "Cookies"],
                    ["passwords", "Passwords"],
                    ["extensions", "Extensions"],
                    ["localStorage", "Local storage"],
                    ["history", "History"],
                    ["bookmarks", "Bookmarks"],
                    ["serviceWorkers", "Service workers"]
                  ] as [keyof TemplateStorage, string][]
                ).map(([key, label]) => (
                  <ToggleRow
                    key={key}
                    label={label}
                    checked={form.storage[key]}
                    onChange={(checked) => update("storage", { ...form.storage, [key]: checked })}
                  />
                ))}
              </div>
            </FormSection>
          </div>
        )}

        {tab === "fingerprint" && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                label="Fingerprint base"
                value={form.fingerprintMode}
                onChange={(event) =>
                  update("fingerprintMode", event.target.value as TemplateFormState["fingerprintMode"])
                }
                options={[
                  { value: "random", label: "Random" },
                  { value: "preset", label: "Fixed preset" }
                ]}
              />
              {form.fingerprintMode === "preset" && (
                <Select
                  label="Preset"
                  value={form.fingerprintPresetId}
                  onChange={(event) => update("fingerprintPresetId", event.target.value)}
                  options={[
                    { value: "", label: "Select a preset..." },
                    ...presets.map((preset) => ({ value: preset.id, label: preset.name }))
                  ]}
                />
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                label="OS"
                value={form.os}
                onChange={(event) => update("os", event.target.value)}
                options={[
                  { value: "", label: "Random" },
                  { value: "Windows", label: "Windows" },
                  { value: "macOS", label: "macOS" },
                  { value: "Linux", label: "Linux" }
                ]}
              />
              <Input
                label="OS version"
                value={form.osVersion}
                onChange={(event) => update("osVersion", event.target.value)}
                placeholder="Random"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Screen"
                value={form.screen}
                onChange={(event) => update("screen", event.target.value)}
                placeholder="Random · e.g. 1920x1080"
              />
              <Input
                label="Timezone"
                value={form.timezone}
                onChange={(event) => update("timezone", event.target.value)}
                placeholder="Random · e.g. America/New_York"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                label="User agent"
                value={form.uaMode}
                onChange={(event) => update("uaMode", event.target.value as TemplateFormState["uaMode"])}
                options={[
                  { value: "random", label: "Random" },
                  { value: "static", label: "Static" }
                ]}
              />
              <Input
                label="Languages"
                value={form.languages}
                onChange={(event) => update("languages", event.target.value)}
                placeholder="Random · e.g. en-US, en"
              />
            </div>

            {form.uaMode === "static" && (
              <Textarea
                label="User agent string"
                value={form.userAgent}
                onChange={(event) => update("userAgent", event.target.value)}
                placeholder="Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ..."
                rows={2}
                className="font-mono text-[11px]"
              />
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Geolocation"
                value={form.geolocation}
                onChange={(event) => update("geolocation", event.target.value)}
                placeholder="Random · e.g. 40.7128, -74.0060"
              />
              <Select
                label="WebRTC"
                value={form.webrtc}
                onChange={(event) =>
                  update("webrtc", event.target.value as TemplateFormState["webrtc"])
                }
                options={[
                  { value: "", label: "Random" },
                  { value: "proxy", label: "Proxy" },
                  { value: "disabled", label: "Disabled" },
                  { value: "real", label: "Real IP" }
                ]}
              />
            </div>

            <FormSection title="Hardware" description="Blank fields are randomized per profile.">
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  label="CPU cores"
                  type="number"
                  min={1}
                  value={form.cpu}
                  onChange={(event) => update("cpu", event.target.value)}
                  placeholder="Random"
                />
                <Input
                  label="RAM (GB)"
                  type="number"
                  min={1}
                  value={form.ram}
                  onChange={(event) => update("ram", event.target.value)}
                  placeholder="Random"
                />
                <Input
                  label="GPU vendor"
                  value={form.gpuVendor}
                  onChange={(event) => update("gpuVendor", event.target.value)}
                  placeholder="Random"
                />
                <Input
                  label="GPU renderer"
                  value={form.gpuRenderer}
                  onChange={(event) => update("gpuRenderer", event.target.value)}
                  placeholder="Random"
                />
              </div>
              <div className="mt-2">
                <ToggleRow
                  label="Hardware noise"
                  description="Canvas and audio noise seeds."
                  checked={form.hardwareNoise}
                  onChange={(checked) => update("hardwareNoise", checked)}
                />
              </div>
            </FormSection>

            <FormSection title="Media devices" description="Blank fields are randomized per profile.">
              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  label="Audio inputs"
                  type="number"
                  min={0}
                  value={form.audioInput}
                  onChange={(event) => update("audioInput", event.target.value)}
                  placeholder="Random"
                />
                <Input
                  label="Audio outputs"
                  type="number"
                  min={0}
                  value={form.audioOutput}
                  onChange={(event) => update("audioOutput", event.target.value)}
                  placeholder="Random"
                />
                <Input
                  label="Video inputs"
                  type="number"
                  min={0}
                  value={form.videoInput}
                  onChange={(event) => update("videoInput", event.target.value)}
                  placeholder="Random"
                />
              </div>
            </FormSection>
          </div>
        )}

        {tab === "storage" && (
          <FormSection title="Storage defaults" description="Applied to every profile created from this template.">
            <div className="grid gap-x-6 sm:grid-cols-2">
              {(
                [
                  ["cookies", "Cookies", "Persist cookies between launches"],
                  ["passwords", "Passwords", "Save site passwords"],
                  ["extensions", "Extensions", "Keep extension state"],
                  ["localStorage", "Local storage", "Persist localStorage"],
                  ["history", "History", "Keep browsing history"],
                  ["bookmarks", "Bookmarks", "Persist bookmarks"],
                  ["serviceWorkers", "Service workers", "Keep service worker caches"]
                ] as [keyof TemplateStorage, string, string][]
              ).map(([key, label, description]) => (
                <ToggleRow
                  key={key}
                  label={label}
                  description={description}
                  checked={form.storage[key]}
                  onChange={(checked) => update("storage", { ...form.storage, [key]: checked })}
                />
              ))}
            </div>
          </FormSection>
        )}

        {tab === "additional" && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="DNS"
                value={form.dns}
                onChange={(event) => update("dns", event.target.value)}
                placeholder="System default"
              />
              <Input
                label="Disable images over (KB)"
                type="number"
                min={0}
                value={form.disableImagesKb}
                onChange={(event) => update("disableImagesKb", event.target.value)}
                placeholder="10"
              />
            </div>
            <Textarea
              label="Command-line flags"
              value={form.flags}
              onChange={(event) => update("flags", event.target.value)}
              placeholder="--flag-one --flag-two"
              rows={3}
              className="font-mono text-[11px]"
            />
            <FormSection title="Protection">
              <ToggleRow
                label="Local cache"
                description="Keep a local browser cache for faster loads."
                checked={form.localCache}
                onChange={(checked) => update("localCache", checked)}
              />
              <ToggleRow
                label="Protect from API delete"
                description="Prevent profiles made from this template from being deleted through the API."
                checked={form.protectApiDelete}
                onChange={(checked) => update("protectApiDelete", checked)}
              />
            </FormSection>
          </div>
        )}

        {tab === "security" && (
          <FormSection
            title="Template password"
            description="Optional. Profiles created from this template inherit the password."
          >
            {hasExistingPassword && !form.clearPassword && (
              <div className="mb-2 flex items-center gap-2">
                <Badge variant="success">Password set</Badge>
                <button
                  type="button"
                  onClick={() => update("clearPassword", true)}
                  className="text-[11px] text-iris-danger hover:underline"
                >
                  Remove password
                </button>
              </div>
            )}
            {form.clearPassword ? (
              <div className="flex items-center gap-2 text-[12px] text-iris-text-dim">
                <span>Password will be removed.</span>
                <button
                  type="button"
                  onClick={() => update("clearPassword", false)}
                  className="text-iris-accent hover:underline"
                >
                  Undo
                </button>
              </div>
            ) : (
              <Input
                label={hasExistingPassword ? "New password" : "Password"}
                type="password"
                value={form.password}
                onChange={(event) => update("password", event.target.value)}
                placeholder={hasExistingPassword ? "Leave blank to keep current" : "Optional"}
                autoComplete="new-password"
              />
            )}
          </FormSection>
        )}

        {tab === "extensions" && (
          <FormSection
            title="Extensions"
            description="Automatically assigned to profiles created from this template."
          >
            {extensions.length === 0 ? (
              <p className="text-[11px] text-iris-text-muted">No extensions installed yet.</p>
            ) : (
              <div className="grid max-h-64 gap-1 overflow-y-auto pr-1 sm:grid-cols-2">
                {extensions.map((extension) => (
                  <label
                    key={extension.id}
                    className={cn(
                      "flex cursor-pointer items-center gap-2 rounded-md border px-2 py-1.5 text-[11px] transition-colors",
                      form.extensionIds.includes(extension.id)
                        ? "border-iris-accent bg-iris-accent-soft/60"
                        : "border-iris-border bg-iris-bg-raised hover:border-iris-border-light"
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={form.extensionIds.includes(extension.id)}
                      onChange={() => toggleExtension(extension.id)}
                      className="h-3.5 w-3.5 shrink-0 accent-iris-accent"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-iris-text">{extension.name}</span>
                      <span className="block truncate text-iris-text-muted">
                        {extension.version ? `v${extension.version} · ` : ""}
                        {extension.source}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
          </FormSection>
        )}

        {error && (
          <div className="rounded-md border border-iris-danger/40 bg-iris-danger-soft px-3 py-2 text-[12px] text-iris-text">
            {error}
          </div>
        )}

        <div className="flex justify-end gap-2 border-t border-iris-border pt-3">
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={saving || !form.name.trim()}>
            {saving ? "Saving..." : isEditing ? "Save template" : "Create template"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
