/**
 * Browser identity helpers shared by the importer, migrations and the UI.
 * Profiles carry `browser:<key>` in their icon field so the renderer can draw
 * the real Chrome/Edge/Firefox logo instead of a generic globe.
 */

import { PROFILE_NAME_MAX, clampText } from "./limits";

export type BrowserKey =
  | "chrome"
  | "chromium"
  | "edge"
  | "firefox"
  | "brave"
  | "opera"
  | "vivaldi"
  | "yandex"
  | "safari";

export function browserKey(browser?: string): BrowserKey {
  const value = String(browser || "").toLowerCase();
  if (value.includes("edge")) return "edge";
  if (value.includes("brave")) return "brave";
  if (value.includes("firefox")) return "firefox";
  if (value.includes("opera")) return "opera";
  if (value.includes("vivaldi")) return "vivaldi";
  if (value.includes("yandex")) return "yandex";
  if (value.includes("safari")) return "safari";
  if (value.includes("chromium")) return "chromium";
  return "chrome";
}

/** "Default" -> "Main", "Profile 2" -> "P2"; other names stay as-is. */
export function shortProfileTag(profile: string): string {
  // Old imports were capped mid-name ("Profile 2 ("), so strip dangling
  // brackets and counters before matching.
  const value = String(profile || "")
    .trim()
    .replace(/\s*\(\d*\)?\s*$/, "")
    .trim();
  if (/^default/i.test(value)) return "Main";
  const numbered = value.match(/^profile\s*(\d+)/i);
  if (numbered) return `P${numbered[1]}`;
  return value;
}

/**
 * "RUBICON-ADMIN" + "Main" -> "RUBICON-ADMIN · Main", dropping the spaces
 * around the separator when the hostname is long enough to hit the cap.
 */
export function machineProfileTitle(machine: string | undefined, tag: string): string {
  const host = String(machine || "").trim();
  const label = tag.trim();
  if (!host) return label;
  const spaced = `${host} · ${label}`;
  if (Array.from(spaced).length <= PROFILE_NAME_MAX) return spaced;
  return `${host}·${label}`;
}

/**
 * Reserve a unique profile title, keeping the " (2)" suffix inside the cap
 * instead of truncating it away.
 */
export function uniqueProfileName(base: string, taken: Set<string>): string {
  const cleaned = base.replace(/\s+/g, " ").trim() || "Browser profile";
  const first = clampText(cleaned, PROFILE_NAME_MAX);
  if (!taken.has(first.toLowerCase())) return first;
  for (let index = 2; index < 1000; index++) {
    const suffix = ` (${index})`;
    const stem = clampText(cleaned, PROFILE_NAME_MAX - suffix.length)
      .replace(/[·\s]+$/, "")
      .trim();
    const candidate = stem + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return clampText(`${cleaned} (${Date.now()})`, PROFILE_NAME_MAX);
}

export function browserFromIcon(icon?: string): BrowserKey | undefined {
  if (!icon || !icon.startsWith("browser:")) return undefined;
  return icon.slice("browser:".length) as BrowserKey;
}

export function browserIcon(browser?: string): string {
  return `browser:${browserKey(browser)}`;
}
