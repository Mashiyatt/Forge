import rawCatalog from "../../../src-tauri/toolchains.json";

export type ToolchainLanguage = "python" | "node" | "c";
export type ArchiveKind = "tar.gz" | "tar.xz";

export interface CatalogEntry {
  id: string;
  label: string;
  language: ToolchainLanguage;
  version: string;
  platform: string;
  archive: ArchiveKind;
  url: string;
  sha256: string;
  size: number;
  stripComponents: number;
  binaries: Record<string, string>;
  homepage: string;
  notes: string;
}

export interface CatalogIssue {
  path: string;
  message: string;
}

const LANGS: ToolchainLanguage[] = ["python", "node", "c"];
const ARCHIVES: ArchiveKind[] = ["tar.gz", "tar.xz"];
const ID_PATTERN = /^[a-z][a-z0-9]*(?:[-.][a-z0-9]+)*$/;
const HASH_PATTERN = /^[a-f0-9]{64}$/;
const PLATFORM_PATTERN = /^[a-z0-9]+-[a-z0-9_]+$/;

function isSafeRelative(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 200) return false;
  if (value.startsWith("/") || /^[A-Za-z]:/.test(value)) return false;
  return value
    .split("/")
    .every((segment) => segment !== "" && segment !== "." && segment !== "..");
}

export function parseCatalog(value: unknown): { entries: CatalogEntry[]; issues: CatalogIssue[] } {
  const issues: CatalogIssue[] = [];
  const entries: CatalogEntry[] = [];
  const seen = new Set<string>();

  if (!value || typeof value !== "object") {
    return { entries, issues: [{ path: "", message: "Catalog must be an object." }] };
  }
  const root = value as Record<string, unknown>;
  if (root.version !== 1) {
    issues.push({ path: "version", message: "Unsupported catalog version." });
  }
  if (!Array.isArray(root.entries)) {
    return { entries, issues: [...issues, { path: "entries", message: "Catalog has no entries." }] };
  }

  root.entries.forEach((candidate, index) => {
    const label = `entries[${index}]`;
    if (!candidate || typeof candidate !== "object") {
      issues.push({ path: label, message: "Entry must be an object." });
      return;
    }
    const input = candidate as Record<string, unknown>;
    const id = typeof input.id === "string" ? input.id : "";
    if (!ID_PATTERN.test(id) || id.length > 40) {
      issues.push({ path: `${label}.id`, message: "Invalid toolchain id." });
      return;
    }
    if (seen.has(id)) {
      issues.push({ path: `${label}.id`, message: `Duplicate toolchain id "${id}".` });
      return;
    }

    const language = input.language as ToolchainLanguage;
    if (!LANGS.includes(language)) {
      issues.push({ path: `${label}.language`, message: "Unsupported language." });
      return;
    }
    const platform = typeof input.platform === "string" ? input.platform : "";
    if (!PLATFORM_PATTERN.test(platform)) {
      issues.push({ path: `${label}.platform`, message: "Invalid platform identifier." });
      return;
    }
    const archive = input.archive as ArchiveKind;
    if (!ARCHIVES.includes(archive)) {
      issues.push({ path: `${label}.archive`, message: "Unsupported archive format." });
      return;
    }
    const url = typeof input.url === "string" ? input.url : "";
    if (!/^https:\/\/[^\s]+$/.test(url)) {
      issues.push({ path: `${label}.url`, message: "Downloads must use an https URL." });
      return;
    }
    const sha256 = typeof input.sha256 === "string" ? input.sha256 : "";
    if (!HASH_PATTERN.test(sha256)) {
      issues.push({ path: `${label}.sha256`, message: "A lowercase SHA-256 is required." });
      return;
    }
    const size = typeof input.size === "number" ? input.size : 0;
    if (!Number.isInteger(size) || size < 1024 || size > 2_000_000_000) {
      issues.push({ path: `${label}.size`, message: "Archive size is out of range." });
      return;
    }
    const stripComponents =
      typeof input.stripComponents === "number" ? input.stripComponents : 0;
    if (!Number.isInteger(stripComponents) || stripComponents < 0 || stripComponents > 3) {
      issues.push({ path: `${label}.stripComponents`, message: "Invalid strip level." });
      return;
    }
    if (!input.binaries || typeof input.binaries !== "object") {
      issues.push({ path: `${label}.binaries`, message: "At least one binary is required." });
      return;
    }
    const binaries: Record<string, string> = {};
    for (const [role, path] of Object.entries(input.binaries as Record<string, unknown>)) {
      if (!/^[a-z][a-z0-9]{0,20}$/.test(role) || !isSafeRelative(path)) {
        issues.push({ path: `${label}.binaries.${role}`, message: "Invalid binary path." });
        return;
      }
      binaries[role] = path;
    }
    if (Object.keys(binaries).length === 0) {
      issues.push({ path: `${label}.binaries`, message: "At least one binary is required." });
      return;
    }

    seen.add(id);
    entries.push({
      id,
      label: typeof input.label === "string" && input.label.trim() ? input.label.trim() : id,
      language,
      version: typeof input.version === "string" ? input.version : "",
      platform,
      archive,
      url,
      sha256,
      size,
      stripComponents,
      binaries,
      homepage: typeof input.homepage === "string" ? input.homepage : "",
      notes: typeof input.notes === "string" ? input.notes : "",
    });
  });

  return { entries, issues };
}

const parsed = parseCatalog(rawCatalog);

export const CATALOG: CatalogEntry[] = parsed.entries;
export const CATALOG_ISSUES: CatalogIssue[] = parsed.issues;

export const LANGUAGE_LABELS: Record<ToolchainLanguage, string> = {
  python: "Python",
  node: "Node.js",
  c: "C / C++",
};

export function catalogForPlatform(platform: string | null): CatalogEntry[] {
  if (!platform) return [];
  return CATALOG.filter((entry) => entry.platform === platform);
}

export function catalogEntry(id: string): CatalogEntry | null {
  return CATALOG.find((entry) => entry.id === id) ?? null;
}

export function guessHostPlatform(): string {
  if (typeof navigator === "undefined") return "unknown";
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return "android-aarch64";
  if (/Linux/i.test(ua)) return "linux-x86_64";
  if (/Mac OS X/i.test(ua)) return "macos-aarch64";
  if (/Windows/i.test(ua)) return "windows-x86_64";
  return "browser";
}
