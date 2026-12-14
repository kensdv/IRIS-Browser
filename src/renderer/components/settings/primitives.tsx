import React from "react";
import { Check } from "lucide-react";
import { cn } from "../../lib/utils";

/** Flat, light Octo-style palette shared by folders, tags and workspaces. */
export const PALETTE = [
  "#2E6BE6",
  "#7A5AF8",
  "#D444F1",
  "#EE46BC",
  "#F04438",
  "#F79009",
  "#EAAA08",
  "#12B76A",
  "#0E9384",
  "#2E90FA",
  "#667085",
  "#101828"
];

/* -------------------------------------------------------------------------- */
/* Section / row shells                                                       */
/* -------------------------------------------------------------------------- */

export function SettingsSection({
  title,
  description,
  actions,
  children,
  className
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-lg border border-iris-border bg-iris-bg-raised",
        className
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-iris-border px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-[13px] font-semibold text-iris-text">{title}</h2>
          {description && (
            <p className="mt-0.5 text-xs leading-relaxed text-iris-text-dim">{description}</p>
          )}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <div className="px-4 py-3">{children}</div>
    </section>
  );
}

export function SettingsRow({
  title,
  description,
  children,
  compact = false,
  className
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "iris-density-row flex items-center justify-between gap-4 border-t border-iris-border/70 first:border-t-0",
        compact ? "py-2 first:pt-0 last:pb-0" : "py-3 first:pt-0 last:pb-0",
        className
      )}
    >
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-iris-text">{title}</div>
        {description && (
          <p className="mt-0.5 text-xs leading-relaxed text-iris-text-dim">{description}</p>
        )}
      </div>
      {children && <div className="shrink-0">{children}</div>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Color picker                                                               */
/* -------------------------------------------------------------------------- */

export function ColorPicker({
  value,
  onChange,
  colors = PALETTE,
  label = "Color"
}: {
  value: string;
  onChange: (color: string) => void;
  colors?: string[];
  label?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-iris-text-dim">{label}</span>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={label}>
        {colors.map((color) => {
          const active = color.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={color}
              type="button"
              role="radio"
              aria-checked={active}
              aria-label={color}
              title={color}
              onClick={() => onChange(color)}
              className={cn(
                "grid h-6 w-6 place-items-center rounded-full border transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-accent",
                active
                  ? "scale-110 border-transparent ring-2 ring-iris-accent ring-offset-2 ring-offset-iris-bg-raised"
                  : "border-black/10 hover:scale-105"
              )}
              style={{ backgroundColor: color }}
            >
              {active && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Permission checkboxes                                                      */
/* -------------------------------------------------------------------------- */

export interface PermissionOption {
  key: string;
  label: string;
  hint?: string;
}

export function PermissionGrid({
  options,
  value,
  onChange,
  columns = 2
}: {
  options: PermissionOption[];
  value: Record<string, boolean>;
  onChange: (next: Record<string, boolean>) => void;
  columns?: 1 | 2 | 3;
}) {
  return (
    <div
      className={cn(
        "grid gap-x-4 gap-y-1.5",
        columns === 1 && "grid-cols-1",
        columns === 2 && "grid-cols-1 sm:grid-cols-2",
        columns === 3 && "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3"
      )}
    >
      {options.map((option) => {
        const checked = !!value[option.key];
        return (
          <label
            key={option.key}
            className="flex cursor-pointer items-start gap-2 rounded-md px-1.5 py-1 text-[13px] text-iris-text transition-colors hover:bg-iris-bg-hover"
          >
            <span className="relative mt-0.5 shrink-0">
              <input
                type="checkbox"
                checked={checked}
                onChange={(event) =>
                  onChange({ ...value, [option.key]: event.target.checked })
                }
                className="peer sr-only"
              />
              <span
                className={cn(
                  "grid h-4 w-4 place-items-center rounded border transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-iris-accent",
                  checked
                    ? "border-iris-accent bg-iris-accent"
                    : "border-iris-border-light bg-iris-bg-base"
                )}
              >
                {checked && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
              </span>
            </span>
            <span className="min-w-0">
              <span className="block leading-5">{option.label}</span>
              {option.hint && (
                <span className="block text-[11px] leading-4 text-iris-text-muted">
                  {option.hint}
                </span>
              )}
            </span>
          </label>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Formatting helpers                                                         */
/* -------------------------------------------------------------------------- */

export function formatTimestamp(ts?: number): string {
  if (!ts) return "—";
  try {
    return new Date(ts).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric"
    });
  } catch {
    return "—";
  }
}

export function formatRelative(ts?: number): string {
  if (!ts) return "Never";
  const diff = Date.now() - ts;
  if (diff < 0) return "Just now";
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return "Just now";
  if (diff < hour) return `${Math.floor(diff / minute)}m ago`;
  if (diff < day) return `${Math.floor(diff / hour)}h ago`;
  if (diff < 30 * day) return `${Math.floor(diff / day)}d ago`;
  return formatTimestamp(ts);
}

export function maskToken(token: string): string {
  if (!token) return "—";
  if (token.length <= 10) return "••••••••";
  return `${token.slice(0, 5)}••••••••${token.slice(-4)}`;
}

export function toFileUrl(path: string): string {
  const normalized = path.replace(/\\/g, "/");
  return `file:///${normalized.replace(/^\/+/, "")}`;
}

export function parseJson<T>(raw: string | undefined | null, fallback: T): T {
  if (!raw) return fallback;
  try {
    const value = JSON.parse(raw);
    return (value ?? fallback) as T;
  } catch {
    return fallback;
  }
}
