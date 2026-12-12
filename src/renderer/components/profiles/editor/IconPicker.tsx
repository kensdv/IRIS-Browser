import React from "react";
import { cn } from "../../../lib/utils";

export const PROFILE_ICONS = [
  "🦊",
  "🐺",
  "🐱",
  "🐼",
  "🦁",
  "🐯",
  "🐸",
  "🦉",
  "🐙",
  "🦄",
  "🚀",
  "🛰️",
  "🌐",
  "🧭",
  "🔷",
  "🔶",
  "🟣",
  "🟢",
  "🟡",
  "⚫"
] as const;

interface IconPickerProps {
  value?: string;
  onChange: (icon: string) => void;
  size?: "sm" | "md";
}

export function IconPicker({ value, onChange, size = "md" }: IconPickerProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-iris-text-dim">Profile icon</span>
      <div className="grid grid-cols-10 gap-1">
        {PROFILE_ICONS.map((icon) => {
          const selected = (value || PROFILE_ICONS[0]) === icon;
          return (
            <button
              key={icon}
              type="button"
              onClick={() => onChange(icon)}
              aria-label={`Use icon ${icon}`}
              aria-pressed={selected}
              className={cn(
                "grid place-items-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold",
                size === "sm" ? "h-7 text-base" : "h-8 text-lg",
                selected
                  ? "border-iris-gold bg-iris-gold-soft"
                  : "border-iris-border bg-iris-bg-inset hover:border-iris-border-light hover:bg-iris-bg-hover"
              )}
            >
              <span aria-hidden>{icon}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ProfileIconBadge({ icon, size = "md" }: { icon?: string; size?: "sm" | "md" | "lg" }) {
  const dims = size === "lg" ? "h-11 w-11 text-2xl" : size === "sm" ? "h-7 w-7 text-base" : "h-9 w-9 text-xl";
  return (
    <div className={cn("grid shrink-0 place-items-center rounded-lg border border-iris-border bg-iris-bg-inset", dims)}>
      <span aria-hidden>{icon || PROFILE_ICONS[0]}</span>
    </div>
  );
}
