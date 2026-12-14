import React from "react";
import { cn } from "../../../lib/utils";
import { SOCIAL_PROFILE_ICONS, SocialIcon, platformFromIcon } from "../SocialIcon";
import { BrowserIcon, repairIconText } from "../../ui/BrowserIcon";
import { browserFromIcon, type BrowserKey } from "../../../../shared/browserBrand";

const BROWSER_ICONS: { key: BrowserKey; label: string }[] = [
  { key: "chrome", label: "Chrome" },
  { key: "edge", label: "Edge" },
  { key: "firefox", label: "Firefox" },
  { key: "brave", label: "Brave" },
  { key: "opera", label: "Opera" }
];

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
      <span className="mt-1 text-xs font-medium text-iris-text-dim">Browser</span>
      <div className="grid grid-cols-10 gap-1">
        {BROWSER_ICONS.map(({ key, label }) => {
          const icon = `browser:${key}`;
          const selected = value === icon;
          return (
            <button
              key={icon}
              type="button"
              onClick={() => onChange(icon)}
              aria-label={`Use ${label} icon`}
              aria-pressed={selected}
              title={label}
              className={cn(
                "grid place-items-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold",
                size === "sm" ? "h-7" : "h-8",
                selected
                  ? "border-iris-gold bg-iris-gold-soft"
                  : "border-iris-border bg-iris-bg-inset hover:border-iris-border-light hover:bg-iris-bg-hover"
              )}
            >
              <BrowserIcon browser={key} className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} />
            </button>
          );
        })}
      </div>
      <span className="mt-1 text-xs font-medium text-iris-text-dim">Social</span>
      <div className="grid grid-cols-10 gap-1">
        {SOCIAL_PROFILE_ICONS.map((platform) => {
          const icon = `social:${platform}`;
          const selected = value === icon;
          return (
            <button
              key={icon}
              type="button"
              onClick={() => onChange(icon)}
              aria-label={`Use ${platform} icon`}
              aria-pressed={selected}
              title={platform}
              className={cn(
                "grid place-items-center rounded-md border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-iris-gold",
                size === "sm" ? "h-7" : "h-8",
                selected
                  ? "border-iris-gold bg-iris-gold-soft"
                  : "border-iris-border bg-iris-bg-inset hover:border-iris-border-light hover:bg-iris-bg-hover"
              )}
            >
              <SocialIcon platform={platform} className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function ProfileIconBadge({ icon, size = "md" }: { icon?: string; size?: "sm" | "md" | "lg" }) {
  const dims = size === "lg" ? "h-11 w-11 text-2xl" : size === "sm" ? "h-7 w-7 text-base" : "h-9 w-9 text-xl";
  const platform = platformFromIcon(icon);
  const browser = browserFromIcon(icon);
  const label = repairIconText(icon);
  return (
    <div className={cn("grid shrink-0 place-items-center rounded-lg border border-iris-border bg-iris-bg-inset", dims)}>
      {browser ? (
        <BrowserIcon
          browser={browser}
          className={size === "lg" ? "h-7 w-7" : size === "sm" ? "h-4 w-4" : "h-6 w-6"}
        />
      ) : platform ? (
        <SocialIcon platform={platform} className={size === "lg" ? "h-6 w-6" : size === "sm" ? "h-4 w-4" : "h-5 w-5"} />
      ) : (
        <span aria-hidden>{label || PROFILE_ICONS[0]}</span>
      )}
    </div>
  );
}
