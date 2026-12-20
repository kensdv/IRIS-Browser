import React, { createContext, useContext, useEffect, useState } from "react";

// IRIS ships a dark and a light workspace. "system" follows the OS setting.
export type Theme = "light" | "dark" | "system";
type ResolvedTheme = "light" | "dark";

/** How tightly rows and spacing are packed. */
export type Density = "comfortable" | "compact";

/** Accent palette presets. The CSS lives in styles/tokens.css. */
export type Accent = "aura" | "violet" | "amber" | "rose" | "emerald" | "blue";

export const ACCENT_PRESETS: { value: Accent; label: string; color: string }[] = [
  { value: "aura", label: "Aura", color: "#00F0FF" },
  { value: "violet", label: "Violet", color: "#A78BFA" },
  { value: "amber", label: "Amber", color: "#FBBF24" },
  { value: "rose", label: "Rose", color: "#FB7185" },
  { value: "emerald", label: "Emerald", color: "#00A67E" },
  { value: "blue", label: "Blue", color: "#60A5FA" }
];

const THEME_KEY = "iris.setting.theme";
const DENSITY_KEY = "iris.setting.compactDensity";
const ACCENT_KEY = "iris.setting.accent";

const ACCENTS = new Set<string>(ACCENT_PRESETS.map((preset) => preset.value));

interface ThemeContextType {
  theme: Theme;
  resolvedTheme: ResolvedTheme;
  density: Density;
  accent: Accent;
  setTheme: (theme: Theme) => void;
  setDensity: (density: Density) => void;
  setAccent: (accent: Accent) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function readLocal(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function writeLocal(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Persistence is best-effort; the current session still switches.
  }
}

function readStoredTheme(): Theme {
  const value = readLocal(THEME_KEY);
  if (value === "light" || value === "dark" || value === "system") return value;
  return "light";
}

function readStoredDensity(): Density {
  return readLocal(DENSITY_KEY) === true ? "compact" : "comfortable";
}

function readStoredAccent(): Accent {
  const value = readLocal(ACCENT_KEY);
  return typeof value === "string" && ACCENTS.has(value) ? (value as Accent) : "emerald";
}

export function resolveTheme(theme: Theme): ResolvedTheme {
  if (theme === "system") {
    const prefersDark =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    return prefersDark ? "dark" : "light";
  }
  return theme;
}

function applyTheme(resolved: ResolvedTheme) {
  document.documentElement.dataset.theme = resolved;
  // Native controls (select menus, scrollbars) follow the same theme.
  document.documentElement.style.colorScheme = resolved;
}

/**
 * Apply the saved look before React paints, so a light workspace never
 * flashes dark (or a compact list never flashes at full height).
 */
export function applyStoredAppearance(): void {
  if (typeof document === "undefined") return;
  applyTheme(resolveTheme(readStoredTheme()));
  document.documentElement.dataset.density = readStoredDensity();
  document.documentElement.dataset.accent = readStoredAccent();
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(() => readStoredTheme());
  const [density, setDensityState] = useState<Density>(() => readStoredDensity());
  const [accent, setAccentState] = useState<Accent>(() => readStoredAccent());
  const resolvedTheme = resolveTheme(theme);

  useEffect(() => {
    applyTheme(resolveTheme(theme));
  }, [theme]);

  useEffect(() => {
    if (theme !== "system") return;
    const query = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!query?.addEventListener) return;
    const listener = () => applyTheme(resolveTheme("system"));
    query.addEventListener("change", listener);
    return () => query.removeEventListener("change", listener);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.density = density;
  }, [density]);

  useEffect(() => {
    document.documentElement.dataset.accent = accent;
  }, [accent]);

  // The main-process settings are the source of truth. Local storage only
  // covers the first paint; adopt the stored values once they arrive.
  useEffect(() => {
    let alive = true;
    Promise.resolve()
      .then(() => window.iris?.settings?.get?.())
      .then((stored) => {
        if (!alive || !stored) return;
        if (stored.theme === "light" || stored.theme === "dark" || stored.theme === "system") {
          setThemeState(stored.theme);
        }
        if (typeof stored.compactDensity === "boolean") {
          setDensityState(stored.compactDensity ? "compact" : "comfortable");
        }
        if (typeof stored.accent === "string" && ACCENTS.has(stored.accent)) {
          setAccentState(stored.accent as Accent);
        }
      })
      .catch(() => {
        // The renderer can boot before the main process answers; local wins.
      });
    return () => {
      alive = false;
    };
  }, []);

  const setTheme = (next: Theme) => {
    setThemeState(next);
    writeLocal(THEME_KEY, next);
  };

  const setDensity = (next: Density) => {
    setDensityState(next);
    writeLocal(DENSITY_KEY, next === "compact");
  };

  const setAccent = (next: Accent) => {
    setAccentState(next);
    writeLocal(ACCENT_KEY, next);
  };

  return (
    <ThemeContext.Provider
      value={{ theme, resolvedTheme, density, accent, setTheme, setDensity, setAccent }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}
