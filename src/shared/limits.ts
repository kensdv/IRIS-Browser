/**
 * Shared text limits. Keeping names short keeps the profile table, tabs and
 * window titles readable; descriptions are capped so a single row cannot
 * stretch the layout.
 */
export const PROFILE_NAME_MAX = 20;
export const PROFILE_NOTE_MAX = 120;
export const FOLDER_NAME_MAX = 24;

/** Trim and cap a string by Unicode code points (so emoji stay intact). */
export function clampText(value: string, max: number): string {
  return Array.from(value.trim()).slice(0, max).join("");
}

export function clampProfileName(value: string): string {
  return clampText(value, PROFILE_NAME_MAX);
}

export function clampProfileNote(value: string | null | undefined): string | null | undefined {
  if (value === null || value === undefined) return value;
  return clampText(value, PROFILE_NOTE_MAX);
}

export function clampFolderName(value: string): string {
  return clampText(value, FOLDER_NAME_MAX);
}
