import React from "react";
import { Toggle } from "../../ui";

export interface StorageSettings {
  cookies: boolean;
  passwords: boolean;
  extensions: boolean;
  localStorage: boolean;
  history: boolean;
  bookmarks: boolean;
  serviceWorkers: boolean;
}

export const DEFAULT_STORAGE: StorageSettings = {
  cookies: true,
  passwords: true,
  extensions: true,
  localStorage: true,
  history: true,
  bookmarks: true,
  serviceWorkers: true
};

const STORAGE_FIELDS: { key: keyof StorageSettings; label: string; hint: string }[] = [
  { key: "cookies", label: "Cookies", hint: "Keep logged-in sessions" },
  { key: "passwords", label: "Passwords", hint: "Saved credentials" },
  { key: "extensions", label: "Extensions", hint: "Installed add-ons" },
  { key: "localStorage", label: "localStorage", hint: "Site local data" },
  { key: "history", label: "History", hint: "Browsing history" },
  { key: "bookmarks", label: "Bookmarks", hint: "Saved bookmarks" },
  { key: "serviceWorkers", label: "Service workers", hint: "Background workers" }
];

interface StorageTabProps {
  value: StorageSettings;
  onChange: (value: StorageSettings) => void;
}

export function StorageTab({ value, onChange }: StorageTabProps) {
  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-iris-text-dim">Cloud storage</h3>
        <span className="text-[10px] text-iris-text-muted">What syncs with this profile</span>
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-2 rounded-lg border border-iris-border bg-iris-bg-inset/50 p-3 sm:grid-cols-3">
        {STORAGE_FIELDS.map((field) => (
          <div key={field.key} className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate text-xs text-iris-text">{field.label}</div>
              <div className="truncate text-[10px] text-iris-text-muted">{field.hint}</div>
            </div>
            <Toggle
              checked={value[field.key]}
              onChange={(e) => onChange({ ...value, [field.key]: e.target.checked })}
              aria-label={`Toggle ${field.label} storage`}
            />
          </div>
        ))}
      </div>
    </section>
  );
}
