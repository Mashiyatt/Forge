import { normalizeRelPath } from "../paths";

export const BUILD_FILE = "forge.build.json";
export const BUILD_DIR = "build";
export const LIBRARY_DIR = "build/lib";

export type BuildLanguage = "c" | "python" | "node" | "rust";
export type BuildKind = "executable" | "shared";

export interface BuildLibrary {
  name: string;
  sources: string[];
  includeDirs: string[];
}

export interface BuildManifest {
  version: 1;
  language: BuildLanguage;
  kind: BuildKind;
  sources: string[];
  includeDirs: string[];
  libraries: BuildLibrary[];
  linkLibraries: string[];
  defines: string[];
  output: string;
  runArgs: string[];
  entry: string | null;
}

export interface BuildIssue {
  path: string;
  message: string;
  severity: "error" | "warning";
}

export interface BuildPlanStep {
  label: string;
  command: string[];
}

export interface BuildRun {
  command: string[];
  env: Record<string, string>;
}

export interface BuildPlan {
  ok: boolean;
  language: BuildLanguage | null;
  manifest: BuildManifest | null;
  issues: BuildIssue[];
  steps: BuildPlanStep[];
  output: string | null;
  libraryDir: string | null;
  run: BuildRun | null;
}

const LANGUAGES: BuildLanguage[] = ["c", "python", "node", "rust"];
const KINDS: BuildKind[] = ["executable", "shared"];
const LIBRARY_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/;
const DEFINE = /^[A-Za-z_][A-Za-z0-9_]*(?:=[^\s]*)?$/;
const MAX_SOURCES = 64;
const MAX_LIBRARIES = 16;
const MAX_RUN_ARGS = 16;
const KNOWN_KEYS = new Set([
  "version",
  "language",
  "kind",
  "sources",
  "includeDirs",
  "libraries",
  "linkLibraries",
  "defines",
  "output",
  "runArgs",
  "entry",
]);

const EMPTY_PLAN: BuildPlan = {
  ok: false,
  language: null,
  manifest: null,
  issues: [],
  steps: [],
  output: null,
  libraryDir: null,
  run: null,
};

function error(path: string, message: string): BuildIssue {
  return { path, message, severity: "error" };
}

function warning(path: string, message: string): BuildIssue {
  return { path, message, severity: "warning" };
}

function projectPath(
  value: unknown,
  path: string,
  issues: BuildIssue[],
): string | null {
  if (typeof value !== "string" || !value.trim()) {
    issues.push(error(path, "A project-relative path is required."));
    return null;
  }
  try {
    const normalized = normalizeRelPath(value);
    if (normalized === "project.json") {
      issues.push(error(path, "project.json is managed by Forge."));
      return null;
    }
    return normalized;
  } catch (cause) {
    issues.push(error(path, cause instanceof Error ? cause.message : String(cause)));
    return null;
  }
}

function pathList(
  value: unknown,
  path: string,
  issues: BuildIssue[],
  limit = MAX_SOURCES,
): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    issues.push(error(path, "Must be an array of project-relative paths."));
    return [];
  }
  if (value.length > limit) {
    issues.push(error(path, `At most ${limit} entries are supported.`));
    return [];
  }
  const out: string[] = [];
  value.forEach((item, index) => {
    const resolved = projectPath(item, `${path}[${index}]`, issues);
    if (resolved) out.push(resolved);
  });
  return out;
}

function stringList(value: unknown, path: string, issues: BuildIssue[], limit: number): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > limit) {
    issues.push(error(path, `Must be an array of at most ${limit} strings.`));
    return [];
  }
  const out: string[] = [];
  value.forEach((item, index) => {
    if (typeof item !== "string" || item.length === 0 || item.length > 200) {
      issues.push(error(`${path}[${index}]`, "Must be a non-empty string under 200 characters."));
      return;
    }
    out.push(item);
  });
  return out;
}

function libraryList(value: unknown, issues: BuildIssue[]): BuildLibrary[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) {
    issues.push(error("libraries", "Must be an array of shared libraries."));
    return [];
  }
  if (value.length > MAX_LIBRARIES) {
    issues.push(error("libraries", `At most ${MAX_LIBRARIES} shared libraries are supported.`));
    return [];
  }
  const libraries: BuildLibrary[] = [];
  const names = new Set<string>();
  value.forEach((item, index) => {
    const base = `libraries[${index}]`;
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      issues.push(error(base, "Must be an object."));
      return;
    }
    const input = item as Record<string, unknown>;
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!LIBRARY_NAME.test(name)) {
      issues.push(
        error(`${base}.name`, "Use 1–40 letters, digits, underscores or dashes."),
      );
      return;
    }
    if (names.has(name)) {
      issues.push(error(`${base}.name`, `Duplicate library "${name}".`));
      return;
    }
    const sources = pathList(input.sources, `${base}.sources`, issues);
    if (sources.length === 0) {
      issues.push(error(`${base}.sources`, "A shared library needs at least one source file."));
      return;
    }
    names.add(name);
    libraries.push({
      name,
      sources,
      includeDirs: pathList(input.includeDirs, `${base}.includeDirs`, issues),
    });
  });
  return libraries;
}

function selectLanguage(input: Record<string, unknown>, issues: BuildIssue[]): BuildLanguage | null {
  const value = input.language;
  if (typeof value !== "string" || !LANGUAGES.includes(value as BuildLanguage)) {
    issues.push(
      error(
        "language",
        `"language" must be one of ${LANGUAGES.map((entry) => `"${entry}"`).join(", ")}.`,
      ),
    );
    return null;
  }
  return value as BuildLanguage;
}

function selectKind(input: Record<string, unknown>, issues: BuildIssue[]): BuildKind {
  if (input.kind === undefined) return "executable";
  if (typeof input.kind !== "string" || !KINDS.includes(input.kind as BuildKind)) {
    issues.push(error("kind", '"kind" must be "executable" or "shared".'));
    return "executable";
  }
  return input.kind as BuildKind;
}

function selectOutput(
  input: Record<string, unknown>,
  kind: BuildKind,
  issues: BuildIssue[],
): string | null {
  const fallback = kind === "shared" ? `${LIBRARY_DIR}/libapp.so` : `${BUILD_DIR}/app`;
  if (input.output === undefined) return fallback;
  const resolved = projectPath(input.output, "output", issues);
  if (!resolved) return null;
  if (!resolved.startsWith(`${BUILD_DIR}/`)) {
    issues.push(error("output", `Build output must stay inside ${BUILD_DIR}/.`));
    return null;
  }
  if (kind === "shared" && !resolved.endsWith(".so")) {
    issues.push(warning("output", "Shared libraries conventionally end in .so."));
  }
  return resolved;
}

function selectDefines(input: Record<string, unknown>, issues: BuildIssue[]): string[] {
  const values = stringList(input.defines, "defines", issues, 32);
  return values.filter((value, index) => {
    if (DEFINE.test(value)) return true;
    issues.push(error(`defines[${index}]`, "Defines must look like NAME or NAME=value."));
    return false;
  });
}

function selectLinkLibraries(input: Record<string, unknown>, issues: BuildIssue[]): string[] {
  const values = stringList(input.linkLibraries, "linkLibraries", issues, 16);
  return values.filter((value, index) => {
    if (LIBRARY_NAME.test(value)) return true;
    issues.push(
      error(`linkLibraries[${index}]`, "Use a bare library name such as m or sqlite3."),
    );
    return false;
  });
}

function checkExists(files: Set<string> | undefined, paths: string[], issues: BuildIssue[], label: string) {
  if (!files) return;
  paths.forEach((path, index) => {
    if (!files.has(path)) {
      issues.push(error(`${label}[${index}]`, `File not found in this project: ${path}`));
    }
  });
}

function relativeFrom(dir: string, target: string): string {
  const from = dir.split("/").filter(Boolean);
  const to = target.split("/").filter(Boolean);
  let shared = 0;
  while (shared < from.length && shared < to.length && from[shared] === to[shared]) {
    shared += 1;
  }
  const up = from.slice(shared).map(() => "..");
  return [...up, ...to.slice(shared)].join("/") || ".";
}

function directoryOf(path: string): string {
  return path.split("/").slice(0, -1).join("/");
}

export function planBuild(
  raw: string,
  options: { files?: Set<string> } = {},
): BuildPlan {
  const issues: BuildIssue[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (cause) {
    return {
      ...EMPTY_PLAN,
      issues: [error("", `Invalid JSON: ${cause instanceof Error ? cause.message : cause}`)],
    };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ...EMPTY_PLAN, issues: [error("", "The manifest must be a JSON object.")] };
  }
  const input = parsed as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (!KNOWN_KEYS.has(key)) {
      issues.push(warning(key, `Unknown field "${key}" is ignored.`));
    }
  }
  if (input.version !== 1) {
    issues.push(error("version", 'Unsupported manifest version; expected 1.'));
  }
  const language = selectLanguage(input, issues);
  if (!language) {
    return { ...EMPTY_PLAN, issues };
  }
  const kind = selectKind(input, issues);
  const output = selectOutput(input, kind, issues);
  const includeDirs = pathList(input.includeDirs, "includeDirs", issues);
  const defines = selectDefines(input, issues);
  const libraries = libraryList(input.libraries, issues);
  const linkLibraries = selectLinkLibraries(input, issues);
  const runArgs = stringList(input.runArgs, "runArgs", issues, MAX_RUN_ARGS);

  let sources: string[] = [];
  let entry: string | null = null;
  if (language === "c") {
    sources = pathList(input.sources, "sources", issues);
    if (sources.length === 0) {
      issues.push(error("sources", "A C build needs at least one source file."));
    }
  } else if (language === "python" || language === "node") {
    entry = projectPath(input.entry, "entry", issues);
    const expected = language === "python" ? [".py"] : [".js", ".mjs", ".cjs"];
    if (entry && !expected.some((suffix) => entry!.endsWith(suffix))) {
      issues.push(warning("entry", `Expected a ${expected.join(" or ")} file.`));
    }
  }

  const manifest: BuildManifest | null =
    language && output
      ? {
          version: 1,
          language,
          kind,
          sources,
          includeDirs,
          libraries,
          linkLibraries,
          defines,
          output,
          runArgs,
          entry,
        }
      : null;

  if (manifest) {
    checkExists(options.files, sources, issues, "sources");
    checkExists(options.files, libraries.flatMap((library) => library.sources), issues, "sources");
    if (entry) checkExists(options.files, [entry], issues, "entry");
  }

  const ok = !issues.some((issue) => issue.severity === "error");
  if (!ok || !manifest) {
    return {
      ...EMPTY_PLAN,
      issues,
      language,
      manifest,
      output: manifest?.output ?? null,
    };
  }

  const steps: BuildPlanStep[] = [];
  let run: BuildRun | null = null;
  const libraryDir = language === "c" ? LIBRARY_DIR : null;

  if (language === "c") {
    const includeArgs = includeDirs.flatMap((dir) => ["-I", dir]);
    const defineArgs = defines.flatMap((define) => ["-D", define]);
    const rpath = relativeFrom(directoryOf(manifest.output), LIBRARY_DIR);

    for (const library of libraries) {
      const allIncludes = [...new Set([...includeDirs, ...library.includeDirs])];
      steps.push({
        label: `Build lib${library.name}.so`,
        command: [
          "cc",
          "-shared",
          "-fPIC",
          ...allIncludes.flatMap((dir) => ["-I", dir]),
          ...defineArgs,
          "-o",
          `${LIBRARY_DIR}/lib${library.name}.so`,
          ...library.sources,
        ],
      });
    }

    steps.push({
      label: kind === "shared" ? "Link shared library" : "Compile and link",
      command: [
        "cc",
        ...(kind === "shared" ? ["-shared", "-fPIC"] : []),
        ...includeArgs,
        ...defineArgs,
        "-o",
        manifest.output,
        ...sources,
        "-L",
        LIBRARY_DIR,
        ...libraries.map((library) => `-l${library.name}`),
        ...linkLibraries.map((library) => `-l${library}`),
        `-Wl,-rpath,$ORIGIN/${rpath}`,
      ],
    });

    if (kind === "executable") {
      run = {
        command: [`./${manifest.output}`, ...runArgs],
        env: { LD_LIBRARY_PATH: LIBRARY_DIR },
      };
    }
  } else if (language === "python" && entry) {
    run = { command: ["python", entry, ...runArgs], env: {} };
  } else if (language === "node" && entry) {
    run = { command: ["node", entry, ...runArgs], env: {} };
  } else if (language === "rust") {
    run = { command: ["cargo", "run", "--quiet", "--", ...runArgs], env: {} };
  }

  return {
    ok: true,
    language,
    manifest,
    issues,
    steps,
    output: manifest.output,
    libraryDir,
    run,
  };
}

export function planSummary(plan: BuildPlan): string {
  if (!plan.manifest) return "No build plan.";
  const parts = [
    plan.manifest.language.toUpperCase(),
    plan.manifest.kind,
    plan.manifest.sources.length > 0 ? `${plan.manifest.sources.length} source(s)` : "no sources",
  ];
  if (plan.manifest.libraries.length > 0) {
    parts.push(`${plan.manifest.libraries.length} shared librar${plan.manifest.libraries.length === 1 ? "y" : "ies"}`);
  }
  return parts.join(" · ");
}
