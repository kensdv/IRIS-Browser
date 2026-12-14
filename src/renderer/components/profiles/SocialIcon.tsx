import React from "react";
import { cn } from "../../lib/utils";
import { BrowserIcon, repairIconText } from "../ui/BrowserIcon";
import { browserFromIcon } from "../../../shared/browserBrand";

/**
 * Social icons are stored in the profile's existing `icon` column as
 * `social:<platform>`. The SVGs live in `assets/social` (Simple Icons and
 * Font Awesome Free) and are served from the renderer's public directory.
 */
export const SOCIAL_PROFILE_ICONS = [
  "facebook",
  "tiktok",
  "instagram",
  "x",
  "youtube",
  "google",
  "linkedin",
  "reddit",
  "discord",
  "snapchat",
  "telegram",
  "spotify",
  "netflix",
  "amazon",
  "github",
  "microsoft",
  "apple",
  "pinterest",
  "twitch",
  "whatsapp",
  "line",
  "viber",
  "tumblr",
  "bluesky",
  "slack",
  "zoom",
  "skype",
  "steam",
  "xbox",
  "soundcloud",
  "deezer",
  "tidal",
  "hulu",
  "patreon",
  "medium",
  "quora",
  "stackoverflow",
  "behance",
  "dribbble",
  "flickr",
  "vimeo",
  "dailymotion"
] as const;

const SOCIAL_ASSETS = new Set<string>(SOCIAL_PROFILE_ICONS);

/**
 * Icons8 color names differ from the platform ids we store. Keeping the map
 * here means the database keeps short stable values while the UI can change
 * artwork without migrating rows.
 */
const ICONS8_FILES: Record<string, string> = {
  facebook: "facebook-new",
  tiktok: "tiktok",
  instagram: "instagram-new",
  x: "x",
  youtube: "youtube-play",
  google: "google-logo",
  linkedin: "linkedin",
  reddit: "reddit",
  discord: "discord",
  snapchat: "snapchat",
  telegram: "telegram-app",
  spotify: "spotify",
  netflix: "netflix",
  amazon: "amazon",
  github: "github",
  microsoft: "microsoft",
  apple: "apple",
  pinterest: "pinterest",
  twitch: "twitch",
  whatsapp: "whatsapp",
  line: "line-me",
  viber: "viber",
  tumblr: "tumblr",
  bluesky: "bluesky",
  slack: "slack",
  zoom: "zoom",
  skype: "skype",
  steam: "steam",
  xbox: "xbox",
  soundcloud: "soundcloud",
  deezer: "deezer",
  tidal: "tidal",
  hulu: "hulu",
  patreon: "patreon",
  medium: "medium",
  quora: "quora",
  stackoverflow: "stackoverflow",
  behance: "behance",
  dribbble: "dribbble",
  flickr: "flickr",
  vimeo: "vimeo",
  dailymotion: "dailymotion"
};

export function platformFromIcon(icon?: string): string | undefined {
  if (!icon || !icon.startsWith("social:")) return undefined;
  const platform = icon.slice("social:".length).toLowerCase();
  return SOCIAL_ASSETS.has(platform) ? platform : undefined;
}

export function socialIconPath(platform: string): string {
  const file = ICONS8_FILES[platform] || platform;
  return `./social/icons8/${file}.png`;
}

export function isSocialIcon(icon?: string): boolean {
  return Boolean(platformFromIcon(icon));
}

export function SocialIcon({
  platform,
  className,
  title
}: {
  platform: string;
  className?: string;
  title?: string;
}) {
  return (
    <img
      src={socialIconPath(platform)}
      alt={title || `${platform} icon`}
      title={title}
      className={cn("h-4 w-4 object-contain", className)}
      draggable={false}
      onError={(event) => {
        // Fall back to the monochrome SVG if an Icons8 file is missing.
        const image = event.currentTarget;
        if (!image.dataset.fallback) {
          image.dataset.fallback = "1";
          image.src = `./social/${platform}.svg`;
        }
      }}
    />
  );
}

/** Renders either a social SVG or the profile's emoji fallback. */
export function ProfileIconValue({
  icon,
  fallback,
  className
}: {
  icon?: string;
  fallback?: string;
  className?: string;
}) {
  const platform = platformFromIcon(icon);
  if (platform) {
    return <SocialIcon platform={platform} className={className} title={platform} />;
  }
  const browser = browserFromIcon(icon);
  if (browser) {
    return <BrowserIcon browser={browser} className={cn("h-4 w-4", className)} />;
  }
  return <span aria-hidden>{repairIconText(icon) || fallback || "🦊"}</span>;
}
