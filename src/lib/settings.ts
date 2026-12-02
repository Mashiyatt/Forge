import { DEFAULT_SETTINGS, type Settings, type ThemeName } from "./types";

const SETTINGS_KEY = "forge.settings.v1";

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function sanitizeSettings(raw: unknown): Settings {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_SETTINGS };
  const input = raw as Partial<Settings>;
  const theme: ThemeName = input.theme === "light" ? "light" : "dark";
  return {
    theme,
    fontSize: clamp(Number(input.fontSize), 11, 26, DEFAULT_SETTINGS.fontSize),
    tabSize: clamp(Number(input.tabSize), 1, 8, DEFAULT_SETTINGS.tabSize),
    autoRefresh: typeof input.autoRefresh === "boolean" ? input.autoRefresh : true,
    defaultPreview: input.defaultPreview === "native" ? "native" : "web",
    confirmDelete: typeof input.confirmDelete === "boolean" ? input.confirmDelete : true,
    accessoryBar: typeof input.accessoryBar === "boolean" ? input.accessoryBar : true,
  };
}

export function loadSettings(): Settings {
  try {
    const stored = localStorage.getItem(SETTINGS_KEY);
    if (!stored) return { ...DEFAULT_SETTINGS };
    return sanitizeSettings(JSON.parse(stored));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage can be unavailable (private mode, quota); settings are non-critical.
  }
}

export function applyTheme(theme: ThemeName): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}
