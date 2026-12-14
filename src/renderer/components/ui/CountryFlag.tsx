import React from "react";
import countryMeta from "../../../shared/countryMeta.json";
import { cn } from "../../lib/utils";

type CountryMeta = { byCode: Record<string, { code: string; name: string }>; byName: Record<string, { code: string; name: string }> };

const meta = countryMeta as CountryMeta;

/**
 * ip-api, Chrome locale data and the Quick Profile list disagree on a handful
 * of country names. Map the common ones before falling back to the metadata.
 */
const NAME_ALIASES: Record<string, string> = {
  usa: "US",
  "u.s.a.": "US",
  "u.s.": "US",
  "united states": "US",
  "united states of america": "US",
  "united kingdom": "GB",
  uk: "GB",
  "great britain": "GB",
  britain: "GB",
  "south korea": "KR",
  "korea, republic of": "KR",
  "republic of korea": "KR",
  "north korea": "KP",
  "korea, democratic people's republic of": "KP",
  russia: "RU",
  "russian federation": "RU",
  vietnam: "VN",
  "viet nam": "VN",
  "czech republic": "CZ",
  czechia: "CZ",
  turkey: "TR",
  turkiye: "TR",
  "türkiye": "TR",
  "ivory coast": "CI",
  "cote d'ivoire": "CI",
  "côte d'ivoire": "CI",
  "cape verde": "CV",
  "cabo verde": "CV",
  iran: "IR",
  "iran, islamic republic of": "IR",
  syria: "SY",
  "syrian arab republic": "SY",
  taiwan: "TW",
  "taiwan, province of china": "TW",
  moldova: "MD",
  "moldova, republic of": "MD",
  bolivia: "BO",
  "bolivia, plurinational state of": "BO",
  venezuela: "VE",
  "venezuela, bolivarian republic of": "VE",
  tanzania: "TZ",
  "tanzania, united republic of": "TZ",
  laos: "LA",
  "lao people's democratic republic": "LA",
  macedonia: "MK",
  "north macedonia": "MK",
  "the netherlands": "NL",
  netherlands: "NL",
  "hong kong": "HK",
  macau: "MO",
  macao: "MO",
  "united arab emirates": "AE",
  uae: "AE",
  "dominican republic": "DO",
  "dominica": "DM"
};

export function resolveCountryCode(code?: string | null, name?: string | null): string | null {
  const rawCode = (code || "").trim().toUpperCase();
  if (/^[A-Z]{2}$/.test(rawCode)) {
    return meta.byCode[rawCode] ? rawCode : rawCode;
  }
  const rawName = (name || "").trim().toLowerCase();
  if (!rawName) return null;
  // Some stored geos put an ISO code in the `country` field.
  if (/^[a-z]{2}$/.test(rawName)) return rawName.toUpperCase();
  if (NAME_ALIASES[rawName]) return NAME_ALIASES[rawName];
  const direct = meta.byName[rawName];
  if (direct) return direct.code;
  // Strip a trailing parenthetical, e.g. "Bolivia (Plurinational State of)".
  const stripped = rawName.replace(/\s*\(.*\)\s*$/, "").trim();
  if (NAME_ALIASES[stripped]) return NAME_ALIASES[stripped];
  const fallback = meta.byName[stripped];
  return fallback ? fallback.code : null;
}

export function countryName(code?: string | null, name?: string | null): string {
  const resolved = resolveCountryCode(code, name);
  if (resolved && meta.byCode[resolved]) return meta.byCode[resolved].name;
  return (name || code || "").toString();
}

interface CountryFlagProps {
  code?: string | null;
  /** Full country name, used when no usable code is present. */
  name?: string | null;
  size?: number;
  className?: string;
  title?: string;
}

export function CountryFlag({ code, name, size = 16, className, title }: CountryFlagProps) {
  const resolved = resolveCountryCode(code, name);
  const label = title || countryName(resolved, name) || "Unknown country";

  if (!resolved) {
    return (
      <span
        className={cn(
          "inline-grid shrink-0 place-items-center rounded-[3px] bg-iris-bg-deep text-[9px] font-semibold text-iris-text-muted ring-1 ring-iris-border",
          className
        )}
        style={{ width: size, height: Math.round(size * 0.75) }}
        title={label}
        aria-label={label}
      >
        ?
      </span>
    );
  }

  return (
    <img
      src={`./flags/${resolved.toLowerCase()}.svg`}
      alt={label}
      title={label}
      width={size}
      height={Math.round(size * 0.75)}
      className={cn("inline-block shrink-0 rounded-[2px] object-cover ring-1 ring-black/10", className)}
      draggable={false}
      loading="lazy"
    />
  );
}
