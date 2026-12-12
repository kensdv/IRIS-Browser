import { app } from "electron";
import fs from "fs";
import path from "path";

/**
 * The profiles whose browser windows were open when IRIS last closed.
 * Kept on disk so a crash or a normal quit can restore the same workspace.
 */
function sessionFile(): string {
  return path.join(app.getPath("userData"), "last-session.json");
}

export function getRememberedProfiles(): string[] {
  try {
    const raw = fs.readFileSync(sessionFile(), "utf8");
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed?.profiles)) return [];
    return parsed.profiles.filter((id: unknown) => typeof id === "string" && id.length > 0);
  } catch {
    return [];
  }
}

function write(profiles: string[]): void {
  try {
    const file = sessionFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ profiles, savedAt: Date.now() }, null, 2));
  } catch {
    // Session restore is best-effort; never block launch or quit.
  }
}

export function rememberRunningProfile(profileId: string): void {
  const current = getRememberedProfiles();
  if (current.includes(profileId)) return;
  write([...current, profileId]);
}

export function forgetRunningProfile(profileId: string): void {
  const current = getRememberedProfiles();
  if (!current.includes(profileId)) return;
  write(current.filter((id) => id !== profileId));
}

export function clearRememberedProfiles(): void {
  write([]);
}
