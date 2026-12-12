import React from "react";
import { AlertCircle, Cpu, Dices, Globe2, Monitor, RefreshCw, ShieldCheck, Sliders } from "lucide-react";
import { Button, Input, Select, Textarea, Toggle } from "../../ui";
import { cn } from "../../../lib/utils";
import type { ConsistencyIssue, Fingerprint, FingerprintMode, FingerprintPreset } from "../../../../shared/ipc";

export type OsKey = "windows" | "macos-intel" | "macos-arm" | "android";

export interface FingerprintDraft extends Fingerprint {
  osVersion?: string;
  geo?: { mode: "ip" | "manual"; lat?: string; lon?: string; accuracy?: string };
  noise?: { webgl?: boolean; canvas?: boolean; audio?: boolean; clientRects?: boolean };
  webrtcDisableUdp?: boolean;
}

export const SCREEN_PRESETS: { label: string; width: number; height: number }[] = [
  { label: "1920 × 1080", width: 1920, height: 1080 },
  { label: "2560 × 1440", width: 2560, height: 1440 },
  { label: "1366 × 768", width: 1366, height: 768 },
  { label: "1536 × 864", width: 1536, height: 864 },
  { label: "1440 × 900", width: 1440, height: 900 },
  { label: "1680 × 1050", width: 1680, height: 1050 },
  { label: "1280 × 720", width: 1280, height: 720 },
  { label: "390 × 844", width: 390, height: 844 },
  { label: "360 × 800", width: 360, height: 800 },
  { label: "412 × 915", width: 412, height: 915 }
];

export const FONT_OPTIONS = [
  "Arial",
  "Helvetica",
  "Times New Roman",
  "Calibri",
  "Verdana",
  "Segoe UI",
  "Tahoma",
  "Trebuchet MS",
  "Georgia",
  "Courier New",
  "Roboto",
  "Noto Sans",
  "Ubuntu",
  "DejaVu Sans",
  "San Francisco",
  "Geneva",
  "Liberation Sans"
];

export const LANGUAGE_OPTIONS = [
  "en-US",
  "en-GB",
  "en",
  "de-DE",
  "fr-FR",
  "es-ES",
  "it-IT",
  "pt-BR",
  "ru-RU",
  "pl-PL",
  "nl-NL",
  "tr-TR",
  "ja-JP",
  "zh-CN",
  "ko-KR",
  "hi-IN",
  "ar-SA"
];

export const TIMEZONE_OPTIONS = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "America/Sao_Paulo",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "Europe/Warsaw",
  "Europe/Moscow",
  "Asia/Dubai",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Shanghai",
  "Asia/Tokyo",
  "Australia/Sydney",
  "UTC"
];

const OS_OPTIONS: { value: OsKey; label: string }[] = [
  { value: "windows", label: "Windows" },
  { value: "macos-intel", label: "macOS (Intel)" },
  { value: "macos-arm", label: "macOS (Apple Silicon)" },
  { value: "android", label: "Android" }
];

const OS_VERSIONS: Record<OsKey, string[]> = {
  windows: ["11", "10"],
  "macos-intel": ["Sonoma 14", "Ventura 13", "Monterey 12"],
  "macos-arm": ["Sonoma 14", "Ventura 13", "Monterey 12"],
  android: ["14", "13", "12"]
};

export function osFromPlatform(platform?: string): OsKey {
  const p = (platform || "").toLowerCase();
  if (p.includes("mac")) return "macos-intel";
  if (p.includes("arm") || p.includes("android")) return "android";
  if (p.includes("linux")) return "android";
  return "windows";
}

const UA_WINDOWS = (version: string) =>
  `Mozilla/5.0 (Windows NT ${version === "11" ? "10.0" : "10.0"}; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36`;

function uaFor(os: OsKey): string {
  switch (os) {
    case "windows":
      return UA_WINDOWS("11");
    case "macos-intel":
      return "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    case "macos-arm":
      return "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
    case "android":
      return "Mozilla/5.0 (Linux; Android 14; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
  }
}

export function applyOS(fp: FingerprintDraft, os: OsKey, version?: string): FingerprintDraft {
  const osVersion = version || OS_VERSIONS[os][0];
  const base: FingerprintDraft = {
    ...fp,
    platform:
      os === "windows" ? "Win32" : os === "android" ? "Linux armv8l" : "MacIntel",
    userAgent: uaFor(os),
    appVersion: uaFor(os).replace(/^Mozilla\//, ""),
    osVersion,
    vendor: os === "macos-arm" ? "Apple Inc." : "Google Inc.",
    webgl:
      os === "windows"
        ? { vendor: "Google Inc. (NVIDIA)", renderer: "ANGLE (NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)" }
        : os === "android"
        ? { vendor: "Qualcomm", renderer: "Adreno 730" }
        : os === "macos-arm"
        ? { vendor: "Apple Inc.", renderer: "Apple M3" }
        : { vendor: "Apple Inc.", renderer: "Apple M2" },
    screen:
      os === "android"
        ? { width: 390, height: 844, availWidth: 390, availHeight: 844, colorDepth: 24, pixelRatio: 3 }
        : { ...fp.screen, pixelRatio: os === "windows" ? 1 : 2 }
  };
  return base;
}

export function createBaseFingerprint(): FingerprintDraft {
  const base: FingerprintDraft = {
    fingerprintVersion: 2,
    userAgent: "",
    platform: "Win32",
    appVersion: "",
    vendor: "Google Inc.",
    language: "en-US",
    languages: ["en-US", "en"],
    timezone: "America/New_York",
    locale: "en-US",
    screen: { width: 1920, height: 1080, availWidth: 1920, availHeight: 1040, colorDepth: 24, pixelRatio: 1 },
    hardware: { hardwareConcurrency: 8, deviceMemory: 8 },
    webgl: { vendor: "Google Inc. (NVIDIA)", renderer: "ANGLE (NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0)" },
    canvasNoiseSeed: 12345,
    audioNoiseSeed: 54321,
    fonts: ["Arial", "Times New Roman", "Calibri", "Verdana", "Segoe UI"],
    webrtcMode: "proxy",
    mediaDevices: { audioInput: 2, audioOutput: 2, videoInput: 1 },
    geo: { mode: "ip" },
    noise: { webgl: true, canvas: true, audio: true, clientRects: true },
    webrtcDisableUdp: false
  };
  return applyOS(base, "windows");
}

interface FingerprintTabProps {
  fp: FingerprintDraft;
  onChange: (fp: FingerprintDraft) => void;
  mode: FingerprintMode;
  onModeChange: (mode: FingerprintMode) => void;
  presets: FingerprintPreset[];
  presetId: string;
  onPresetChange: (id: string) => void;
  issues: ConsistencyIssue[];
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-xs text-iris-text">{label}</div>
        {hint && <div className="text-[10px] text-iris-text-muted">{hint}</div>}
      </div>
      <Toggle checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={`Toggle ${label}`} />
    </div>
  );
}

function Section({
  title,
  icon,
  children
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2.5 rounded-lg border border-iris-border bg-iris-bg-inset/40 p-3">
      <div className="flex items-center gap-2 text-iris-text-dim">
        {icon}
        <h3 className="text-xs font-semibold uppercase tracking-wide">{title}</h3>
      </div>
      {children}
    </section>
  );
}

export function FingerprintTab({
  fp,
  onChange,
  mode,
  onModeChange,
  presets,
  presetId,
  onPresetChange,
  issues
}: FingerprintTabProps) {
  const os = osFromPlatform(fp.platform);
  const languages = fp.languages || [];
  const fonts = fp.fonts || [];
  const geo = fp.geo || { mode: "ip" as const };
  const noise = fp.noise || {};

  const update = (patch: Partial<FingerprintDraft>) => {
    onChange({ ...fp, ...patch });
    if (mode !== "manual") onModeChange("manual");
  };

  const updateNested = (key: "screen" | "hardware" | "webgl" | "mediaDevices", patch: Record<string, unknown>) => {
    onChange({ ...fp, [key]: { ...(fp as any)[key], ...patch } } as FingerprintDraft);
    if (mode !== "manual") onModeChange("manual");
  };

  const setLanguages = (next: string[]) => {
    const normalized = next.length ? next : ["en-US"];
    update({ languages: normalized, language: normalized[0], locale: normalized[0] });
  };

  const toggleLanguage = (lang: string) => {
    if (languages.includes(lang)) setLanguages(languages.filter((l) => l !== lang));
    else setLanguages([...languages, lang]);
  };

  const toggleFont = (font: string) => {
    const next = fonts.includes(font) ? fonts.filter((f) => f !== font) : [...fonts, font];
    update({ fonts: next });
  };

  const changeOS = (nextOs: OsKey) => {
    const next = applyOS(fp, nextOs);
    onChange(next);
    if (mode !== "manual") onModeChange("manual");
  };

  const regenerateUA = () => {
    update({ userAgent: uaFor(os), appVersion: uaFor(os).replace(/^Mozilla\//, "") });
  };

  const handleNewFingerprint = async () => {
    try {
      const generated = (await window.iris.fingerprint.generate("random")) as FingerprintDraft;
      const next = applyOS(generated, os, fp.osVersion);
      next.geo = geo;
      next.noise = noise;
      next.webrtcDisableUdp = fp.webrtcDisableUdp;
      next.fonts = fonts.length ? fonts : generated.fonts;
      next.languages = languages.length ? languages : generated.languages;
      onChange(next);
      onModeChange("manual");
    } catch {
      // keep current fingerprint when generation fails
    }
  };

  const screenPresetValue = SCREEN_PRESETS.findIndex(
    (preset) => preset.width === fp.screen.width && preset.height === fp.screen.height
  );

  const errors = issues.filter((issue) => issue.severity === "error");
  const warnings = issues.filter((issue) => issue.severity === "warning");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-2 rounded-lg border border-iris-border bg-iris-bg-inset/50 p-3">
        <div className="w-36">
          <Select
            label="Mode"
            value={mode}
            onChange={(e) => onModeChange(e.target.value as FingerprintMode)}
            options={[
              { value: "preset", label: "Preset" },
              { value: "random", label: "Random" },
              { value: "manual", label: "Manual" }
            ]}
          />
        </div>
        <div className="min-w-[180px] flex-1">
          <Select
            label="Preset"
            value={presetId}
            onChange={(e) => {
              onPresetChange(e.target.value);
              onModeChange("preset");
            }}
            options={[
              { value: "", label: "Select a preset..." },
              ...presets.map((preset) => ({ value: preset.id, label: preset.name }))
            ]}
            disabled={mode !== "preset"}
          />
        </div>
        <Button variant="secondary" onClick={handleNewFingerprint}>
          <Dices className="h-4 w-4" />
          New fingerprint
        </Button>
      </div>

      {issues.length > 0 && (
        <div className="space-y-1 rounded-lg border border-iris-danger/40 bg-iris-danger-soft px-3 py-2">
          {errors.map((issue, index) => (
            <div key={`e-${index}`} className="flex items-start gap-1.5 text-xs text-iris-danger">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{issue.message}</span>
            </div>
          ))}
          {warnings.map((issue, index) => (
            <div key={`w-${index}`} className="flex items-start gap-1.5 text-xs text-iris-warn">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{issue.message}</span>
            </div>
          ))}
        </div>
      )}

      <Section title="Operating system" icon={<Monitor className="h-3.5 w-3.5" />}>
        <div className="grid gap-2 sm:grid-cols-2">
          <Select
            label="Operating system"
            value={os}
            onChange={(e) => changeOS(e.target.value as OsKey)}
            options={OS_OPTIONS}
          />
          <Select
            label="OS version"
            value={fp.osVersion || OS_VERSIONS[os][0]}
            onChange={(e) => {
              update({ osVersion: e.target.value });
            }}
            options={OS_VERSIONS[os].map((version) => ({ value: version, label: version }))}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Textarea
            label="User agent"
            value={fp.userAgent}
            onChange={(e) => update({ userAgent: e.target.value })}
            rows={2}
            className="font-mono text-[11px]"
          />
          <Button variant="ghost" size="sm" className="w-fit" onClick={regenerateUA}>
            <RefreshCw className="h-3.5 w-3.5" />
            Generate UA
          </Button>
        </div>
      </Section>

      <Section title="Display" icon={<Sliders className="h-3.5 w-3.5" />}>
        <div className="grid gap-2 sm:grid-cols-2">
          <Select
            label="Screen resolution"
            value={screenPresetValue >= 0 ? String(screenPresetValue) : "custom"}
            onChange={(e) => {
              const index = Number(e.target.value);
              const preset = SCREEN_PRESETS[index];
              if (!preset) return;
              updateNested("screen", {
                width: preset.width,
                height: preset.height,
                availWidth: preset.width,
                availHeight: preset.height - (os === "windows" ? 40 : 0)
              });
            }}
            options={[
              ...SCREEN_PRESETS.map((preset, index) => ({ value: String(index), label: preset.label })),
              ...(screenPresetValue < 0 ? [{ value: "custom", label: `${fp.screen.width} × ${fp.screen.height}` }] : [])
            ]}
          />
          <div className="grid grid-cols-2 gap-2">
            <Input
              label="Width"
              value={String(fp.screen.width)}
              onChange={(e) => updateNested("screen", { width: Number(e.target.value.replace(/[^0-9]/g, "")) || 0 })}
              inputMode="numeric"
            />
            <Input
              label="Height"
              value={String(fp.screen.height)}
              onChange={(e) => updateNested("screen", { height: Number(e.target.value.replace(/[^0-9]/g, "")) || 0 })}
              inputMode="numeric"
            />
          </div>
        </div>
      </Section>

      <Section title="Locale" icon={<Globe2 className="h-3.5 w-3.5" />}>
        <div className="grid gap-2 sm:grid-cols-2">
          <Select
            label="Timezone"
            value={fp.timezone}
            onChange={(e) => update({ timezone: e.target.value })}
            options={TIMEZONE_OPTIONS.map((tz) => ({ value: tz, label: tz }))}
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-iris-text-dim">Languages</span>
            <div className="flex flex-wrap gap-1">
              {LANGUAGE_OPTIONS.map((lang) => {
                const active = languages.includes(lang);
                return (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => toggleLanguage(lang)}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[11px] transition-colors",
                      active
                        ? "border-iris-gold/60 bg-iris-gold-soft text-iris-gold"
                        : "border-iris-border bg-iris-bg-inset text-iris-text-dim hover:text-iris-text"
                    )}
                  >
                    {lang}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Section>

      <Section title="Fonts" icon={<ShieldCheck className="h-3.5 w-3.5" />}>
        <div className="flex flex-wrap gap-1">
          {FONT_OPTIONS.map((font) => {
            const active = fonts.includes(font);
            return (
              <button
                key={font}
                type="button"
                onClick={() => toggleFont(font)}
                className={cn(
                  "rounded-md border px-2 py-1 text-[11px] transition-colors",
                  active
                    ? "border-iris-gold/60 bg-iris-gold-soft text-iris-gold"
                    : "border-iris-border bg-iris-bg-inset text-iris-text-dim hover:text-iris-text"
                )}
              >
                {font}
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Geolocation & WebRTC" icon={<Globe2 className="h-3.5 w-3.5" />}>
        <div className="grid gap-2 sm:grid-cols-2">
          <Select
            label="Geolocation"
            value={geo.mode}
            onChange={(e) => update({ geo: { ...geo, mode: e.target.value as "ip" | "manual" } })}
            options={[
              { value: "ip", label: "Based on IP" },
              { value: "manual", label: "Manual coordinates" }
            ]}
          />
          <Select
            label="WebRTC"
            value={fp.webrtcMode}
            onChange={(e) => update({ webrtcMode: e.target.value as Fingerprint["webrtcMode"] })}
            options={[
              { value: "proxy", label: "Based on IP (proxy)" },
              { value: "real", label: "Real IP" },
              { value: "disabled", label: "Disabled" }
            ]}
          />
        </div>
        {geo.mode === "manual" && (
          <div className="grid grid-cols-3 gap-2">
            <Input
              label="Latitude"
              value={geo.lat || ""}
              onChange={(e) => update({ geo: { ...geo, lat: e.target.value } })}
              placeholder="40.7128"
            />
            <Input
              label="Longitude"
              value={geo.lon || ""}
              onChange={(e) => update({ geo: { ...geo, lon: e.target.value } })}
              placeholder="-74.0060"
            />
            <Input
              label="Accuracy (m)"
              value={geo.accuracy || ""}
              onChange={(e) => update({ geo: { ...geo, accuracy: e.target.value.replace(/[^0-9]/g, "") } })}
              placeholder="50"
              inputMode="numeric"
            />
          </div>
        )}
        <ToggleRow
          label="Disable UDP"
          hint="Prevent WebRTC UDP leaks"
          checked={Boolean(fp.webrtcDisableUdp)}
          onChange={(value) => update({ webrtcDisableUdp: value })}
        />
      </Section>

      <Section title="Hardware" icon={<Cpu className="h-3.5 w-3.5" />}>
        <div className="grid gap-2 sm:grid-cols-3">
          <Select
            label="CPU cores"
            value={String(fp.hardware.hardwareConcurrency)}
            onChange={(e) => updateNested("hardware", { hardwareConcurrency: Number(e.target.value) })}
            options={[2, 4, 6, 8, 12, 16, 24].map((n) => ({ value: String(n), label: String(n) }))}
          />
          <Select
            label="RAM (GB)"
            value={String(fp.hardware.deviceMemory)}
            onChange={(e) => updateNested("hardware", { deviceMemory: Number(e.target.value) })}
            options={[2, 4, 8, 16, 32].map((n) => ({ value: String(n), label: String(n) }))}
          />
          <Input
            label="GPU vendor"
            value={fp.webgl.vendor}
            onChange={(e) => updateNested("webgl", { vendor: e.target.value })}
          />
        </div>
        <Input
          label="GPU renderer"
          value={fp.webgl.renderer}
          onChange={(e) => updateNested("webgl", { renderer: e.target.value })}
        />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <ToggleRow
            label="WebGL noise"
            checked={noise.webgl !== false}
            onChange={(value) => update({ noise: { ...noise, webgl: value } })}
          />
          <ToggleRow
            label="Canvas noise"
            checked={noise.canvas !== false}
            onChange={(value) => update({ noise: { ...noise, canvas: value } })}
          />
          <ToggleRow
            label="Audio noise"
            checked={noise.audio !== false}
            onChange={(value) => update({ noise: { ...noise, audio: value } })}
          />
          <ToggleRow
            label="ClientRects"
            checked={noise.clientRects !== false}
            onChange={(value) => update({ noise: { ...noise, clientRects: value } })}
          />
        </div>
      </Section>

      <Section title="Media devices" icon={<Monitor className="h-3.5 w-3.5" />}>
        <div className="grid grid-cols-3 gap-2">
          <Input
            label="Audio inputs"
            value={String(fp.mediaDevices.audioInput)}
            onChange={(e) => updateNested("mediaDevices", { audioInput: Number(e.target.value.replace(/[^0-9]/g, "")) || 0 })}
            inputMode="numeric"
          />
          <Input
            label="Audio outputs"
            value={String(fp.mediaDevices.audioOutput)}
            onChange={(e) => updateNested("mediaDevices", { audioOutput: Number(e.target.value.replace(/[^0-9]/g, "")) || 0 })}
            inputMode="numeric"
          />
          <Input
            label="Video inputs"
            value={String(fp.mediaDevices.videoInput)}
            onChange={(e) => updateNested("mediaDevices", { videoInput: Number(e.target.value.replace(/[^0-9]/g, "")) || 0 })}
            inputMode="numeric"
          />
        </div>
      </Section>
    </div>
  );
}
