export class InvalidPathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidPathError";
  }
}

const MAX_PATH_LENGTH = 512;
const MAX_SEGMENTS = 24;

export function slugifyProjectId(name: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  const stamp = Date.now().toString(36).slice(-5);
  return `${base || "project"}-${stamp}`;
}

export function normalizeRelPath(input: string): string {
  if (typeof input !== "string") {
    throw new InvalidPathError("Path must be a string.");
  }
  const raw = input.trim().replace(/\\/g, "/");
  if (!raw) throw new InvalidPathError("Path cannot be empty.");
  if (raw.length > MAX_PATH_LENGTH) {
    throw new InvalidPathError(`Path is longer than ${MAX_PATH_LENGTH} characters.`);
  }
  if (raw.includes("\0")) {
    throw new InvalidPathError("Path cannot contain null bytes.");
  }
  if (raw.startsWith("/") || /^[a-zA-Z]:\//.test(raw) || raw.startsWith("~")) {
    throw new InvalidPathError("Path must be relative to the project.");
  }
  const segments: string[] = [];
  for (const segment of raw.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      throw new InvalidPathError("Path cannot leave the project folder.");
    }
    if (/[<>:"|?*\u0000-\u001f]/.test(segment)) {
      throw new InvalidPathError(`"${segment}" contains characters that are not allowed in a file name.`);
    }
    if (segment.endsWith(".")) {
      throw new InvalidPathError(`"${segment}" cannot end with a dot.`);
    }
    if (segment.length > 120) {
      throw new InvalidPathError("A file or folder name is too long.");
    }
    segments.push(segment);
  }
  if (segments.length === 0) throw new InvalidPathError("Path cannot be empty.");
  if (segments.length > MAX_SEGMENTS) {
    throw new InvalidPathError("Path is nested too deeply.");
  }
  return segments.join("/");
}

export function joinRel(...parts: string[]): string {
  return normalizeRelPath(parts.filter(Boolean).join("/"));
}

export function parentPath(path: string): string {
  const segments = path.split("/");
  segments.pop();
  return segments.join("/");
}

export function baseName(path: string): string {
  const segments = path.split("/");
  return segments[segments.length - 1] ?? path;
}

export function extensionOf(path: string): string {
  const name = baseName(path);
  const dot = name.lastIndexOf(".");
  return dot <= 0 ? "" : name.slice(dot + 1).toLowerCase();
}

export function resolveProjectRef(fromPath: string, ref: string): string | null {
  const trimmed = ref.trim();
  if (!trimmed) return null;
  if (/^(?:[a-z]+:)?\/\//i.test(trimmed)) return null;
  if (/^(?:data|blob|javascript|mailto|tel|#):/i.test(trimmed)) return null;
  if (trimmed.startsWith("#")) return null;
  const withoutQuery = trimmed.split("#")[0].split("?")[0];
  const target = withoutQuery.startsWith("/")
    ? withoutQuery.replace(/^\/+/, "")
    : `${parentPathUnsafe(fromPath)}/${withoutQuery}`;
  return collapseSegments(target);
}

function parentPathUnsafe(path: string): string {
  const segments = path.split("/");
  segments.pop();
  return segments.join("/");
}

function collapseSegments(path: string): string | null {
  const out: string[] = [];
  for (const segment of path.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (out.length === 0) return null;
      out.pop();
      continue;
    }
    out.push(segment);
  }
  return out.length ? out.join("/") : null;
}

export type LanguageId =
  | "html"
  | "css"
  | "javascript"
  | "json"
  | "markdown"
  | "c"
  | "python"
  | "rust"
  | "text";

export function languageForPath(path: string): LanguageId {
  switch (extensionOf(path)) {
    case "html":
    case "htm":
      return "html";
    case "css":
      return "css";
    case "js":
    case "mjs":
    case "jsx":
    case "ts":
    case "tsx":
      return "javascript";
    case "json":
    case "forgeui":
      return "json";
    case "md":
      return "markdown";
    case "c":
    case "h":
    case "cc":
    case "cpp":
    case "cxx":
    case "hpp":
      return "c";
    case "py":
      return "python";
    case "rs":
      return "rust";
    default:
      return "text";
  }
}

export function isEditableTextFile(path: string): boolean {
  return !isBinaryAsset(path);
}

const BINARY_EXTENSIONS = new Set([
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "ico",
  "bmp",
  "woff",
  "woff2",
  "ttf",
  "otf",
  "mp3",
  "mp4",
  "webm",
  "zip",
  "apk",
  "pdf",
]);

export function isBinaryAsset(path: string): boolean {
  return BINARY_EXTENSIONS.has(extensionOf(path));
}

export function buildFileTree(paths: string[]): import("./types").FileNode[] {
  const root: import("./types").FileNode = {
    name: "",
    path: "",
    kind: "dir",
    children: [],
  };
  for (const path of paths) {
    const segments = path.split("/");
    let node = root;
    segments.forEach((segment, index) => {
      const isLeaf = index === segments.length - 1;
      const nodePath = segments.slice(0, index + 1).join("/");
      let child = node.children?.find((candidate) => candidate.name === segment);
      if (!child) {
        child = {
          name: segment,
          path: nodePath,
          kind: isLeaf ? "file" : "dir",
          ...(isLeaf ? {} : { children: [] }),
        };
        node.children!.push(child);
      }
      node = child;
    });
  }
  const sortNodes = (nodes: import("./types").FileNode[]): import("./types").FileNode[] => {
    nodes.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) if (node.children) sortNodes(node.children);
    return nodes;
  };
  return sortNodes(root.children ?? []);
}
