import React from "react";
import type { BrowserKey } from "../../../shared/browserBrand";

interface BrowserIconProps {
  browser: BrowserKey;
  className?: string;
}

/**
 * Small brand marks for imported browser profiles. These are drawn as SVG so
 * they stay sharp in the profile table and do not depend on an emoji font.
 */
export function BrowserIcon({ browser, className = "h-5 w-5" }: BrowserIconProps) {
  switch (browser) {
    case "edge":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden>
          <circle cx="12" cy="12" r="10" fill="#0EA5E9" />
          <path
            d="M2.6 14.2c.8-3.3 3.8-5.7 7.6-5.7 3.3 0 5.9 1.6 6.9 3.8-1-3.9-4.2-6.8-8.2-6.8-3.7 0-6.9 2.1-8.2 5.1.4 1.3 1 2.6 1.9 3.6z"
            fill="#22C55E"
          />
          <path
            d="M21.4 9.8c.3 1 .5 2 .5 3.1 0 4.4-3.6 8-8 8-2.4 0-4.5-1-6-2.6 1.2 2.8 4 4.7 7.1 4.7 4.9 0 8.9-3.6 8.9-8.1 0-1.8-.5-3.5-1.3-5z"
            fill="#0284C7"
          />
        </svg>
      );
    case "firefox":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden>
          <circle cx="12" cy="12" r="10" fill="#FF7139" />
          <path
            d="M4.5 8.5c1.8-2.6 4.7-4 7.7-4 4.4 0 8 3.1 8 7.1 0 3.3-2.3 5.9-5.4 6.8 1.1-1 1.8-2.4 1.8-4 0-3-2.4-5.4-5.4-5.4-2.2 0-4.1 1.3-5 3.2 1.1-1 2.5-1.6 4.1-1.6 1.9 0 3.4 1.4 3.4 3.1 0 1.6-1.3 2.9-3 2.9-1.4 0-2.6-.9-2.9-2.1-1.7.9-3.4 2.5-3.4 4.7 0 .5.1 1 .2 1.5C3.9 18.4 3 15.6 3 12.6c0-1.5.5-2.9 1.5-4.1z"
            fill="#7B2FBE"
          />
        </svg>
      );
    case "brave":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden>
          <path d="M12 2 21 6l-1.5 9L12 22 4.5 15 3 6z" fill="#FB542B" />
          <path d="m12 6 4 3-1 5-3 3-3-3-1-5z" fill="#fff" />
        </svg>
      );
    case "opera":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden>
          <circle cx="12" cy="12" r="10" fill="#FF1B2D" />
          <ellipse cx="12" cy="12" rx="4.6" ry="7" fill="#fff" />
        </svg>
      );
    case "vivaldi":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden>
          <circle cx="12" cy="12" r="10" fill="#EF3939" />
          <path d="M7 8h2.6l2.4 5 2.4-5H17l-4.1 8h-1.8z" fill="#fff" />
        </svg>
      );
    case "yandex":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden>
          <circle cx="12" cy="12" r="10" fill="#FC3F1D" />
          <path d="M13.6 7h-2c-1.8 0-2.9 1.1-2.9 2.7 0 1.2.5 2 1.5 2.7L8 17h1.9l1.8-3.9h.8V17h1.6V7h-.5zm-1.1 5h-.6c-.9 0-1.4-.5-1.4-1.4 0-.9.5-1.4 1.4-1.4h.6z" fill="#fff" />
        </svg>
      );
    case "safari":
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden>
          <circle cx="12" cy="12" r="10" fill="#0FB5EE" />
          <circle cx="12" cy="12" r="8" fill="#fff" />
          <path d="m15.5 8.5-2 5-5 2 2-5z" fill="#FF3B30" />
        </svg>
      );
    case "chromium":
    case "chrome":
    default:
      return (
        <svg viewBox="0 0 24 24" className={className} aria-hidden>
          <circle cx="12" cy="12" r="10" fill="#fff" />
          <path
            d="M12 2a10 10 0 0 1 8.66 5H12a5 5 0 0 0-4.33 2.5L4.34 4.34A9.97 9.97 0 0 1 12 2z"
            fill="#EA4335"
          />
          <path
            d="M4.34 4.34 7.67 9.5A5 5 0 0 0 7 12c0 1.1.36 2.12.97 2.95L4.1 21.2A10 10 0 0 1 2 12c0-3.1 1.4-5.86 3.6-7.66z"
            fill="#34A853"
          />
          <path
            d="M12 22a10 10 0 0 1-7.9-3.8l3.87-6.25A5 5 0 0 0 12 17c.72 0 1.4-.15 2.02-.42l-3.6 5.4A9.9 9.9 0 0 1 12 22z"
            fill="#FBBC05"
          />
          <circle cx="12" cy="12" r="4" fill="#4285F4" />
        </svg>
      );
  }
}

/**
 * Emoji that were stored as UTF-8 bytes but read as Latin-1 show up as
 * "ðŸ†…". Re-decode them once so old imported icons render again.
 */
export function repairIconText(value?: string): string | undefined {
  if (!value) return value;
  if (!/[\u00c2\u00c3\u00f0\u00e2]/.test(value)) return value;
  try {
    const bytes = Uint8Array.from(value, (char) => char.charCodeAt(0) & 0xff);
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return decoded || value;
  } catch {
    return value;
  }
}
