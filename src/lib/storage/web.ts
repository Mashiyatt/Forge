import { fileSize } from "../format";
import { baseName, joinRel, normalizeRelPath, parentPath, slugifyProjectId } from "../paths";
import { PROJECT_METADATA_FILE } from "../templates";
import type {
  ExportResult,
  FileEntry,
  NewProjectInput,
  ProjectSummary,
} from "../types";
import { createZip } from "../zip";
import type { ForgeStorage } from "./index";

const DB_NAME = "forge";
const DB_VERSION = 1;
const PROJECTS = "projects";
const FILES = "files";

interface ProjectRecord extends ProjectSummary {}

interface FileRecord {
  key: string;
  projectId: string;
  path: string;
  content: string;
  updatedAt: number;
  kind: "file" | "dir";
}

function fileKey(projectId: string, path: string): string {
  return `${projectId}\u0000${path}`;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted"));
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PROJECTS)) {
        db.createObjectStore(PROJECTS, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(FILES)) {
        const store = db.createObjectStore(FILES, { keyPath: "key" });
        store.createIndex("projectId", "projectId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Could not open local storage"));
  });
  return dbPromise;
}

function metadataContent(input: NewProjectInput, id: string, createdAt: number): string {
  return `${JSON.stringify(
    {
      name: input.name,
      type: input.type,
      template: input.template,
      createdAt,
      id,
      version: 1,
    },
    null,
    2,
  )}\n`;
}

export class WebStorage implements ForgeStorage {
  readonly kind = "web" as const;
  readonly label = "Browser storage (IndexedDB)";

  async listProjects(): Promise<ProjectSummary[]> {
    const db = await openDb();
    const tx = db.transaction(PROJECTS, "readonly");
    const all = await request(tx.objectStore(PROJECTS).getAll() as IDBRequest<ProjectRecord[]>);
    await txDone(tx);
    return all.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async createProject(input: NewProjectInput): Promise<ProjectSummary> {
    const name = input.name.trim();
    if (!name) throw new Error("Project name cannot be empty.");
    if (name.length > 60) throw new Error("Project name is too long (max 60 characters).");

    const db = await openDb();
    const existing = await this.listProjects();
    let id = slugifyProjectId(name);
    let suffix = 2;
    while (existing.some((project) => project.id === id)) {
      id = `${slugifyProjectId(name)}-${suffix}`;
      suffix += 1;
    }

    const now = Date.now();
    const summary: ProjectSummary = {
      id,
      name,
      type: input.type,
      template: input.template,
      createdAt: now,
      updatedAt: now,
    };

    const tx = db.transaction([PROJECTS, FILES], "readwrite");
    tx.objectStore(PROJECTS).put(summary);
    const fileStore = tx.objectStore(FILES);
    const written = new Set<string>();
    for (const file of input.files) {
      const path = normalizeRelPath(file.path);
      if (written.has(path)) continue;
      written.add(path);
      fileStore.put({
        key: fileKey(id, path),
        projectId: id,
        path,
        content: file.content,
        updatedAt: now,
        kind: "file",
      } satisfies FileRecord);
    }
    if (!written.has(PROJECT_METADATA_FILE)) {
      fileStore.put({
        key: fileKey(id, PROJECT_METADATA_FILE),
        projectId: id,
        path: PROJECT_METADATA_FILE,
        content: metadataContent(input, id, now),
        updatedAt: now,
        kind: "file",
      } satisfies FileRecord);
    }
    await txDone(tx);
    return summary;
  }

  async renameProject(id: string, name: string): Promise<ProjectSummary> {
    const trimmed = name.trim();
    if (!trimmed) throw new Error("Project name cannot be empty.");
    if (trimmed.length > 60) throw new Error("Project name is too long (max 60 characters).");
    const db = await openDb();
    const tx = db.transaction(PROJECTS, "readwrite");
    const store = tx.objectStore(PROJECTS);
    const project = await request(store.get(id) as IDBRequest<ProjectRecord | undefined>);
    if (!project) throw new Error("Project not found.");
    const next: ProjectSummary = { ...project, name: trimmed, updatedAt: Date.now() };
    store.put(next);
    await txDone(tx);
    return next;
  }

  async deleteProject(id: string): Promise<void> {
    const db = await openDb();
    const tx = db.transaction([PROJECTS, FILES], "readwrite");
    tx.objectStore(PROJECTS).delete(id);
    const fileStore = tx.objectStore(FILES);
    const keys = await request(fileStore.index("projectId").getAllKeys(id));
    for (const key of keys) fileStore.delete(key);
    await txDone(tx);
  }

  async listFiles(id: string): Promise<FileEntry[]> {
    const db = await openDb();
    const tx = db.transaction(FILES, "readonly");
    const records = await request(
      tx.objectStore(FILES).index("projectId").getAll(id) as IDBRequest<FileRecord[]>,
    );
    await txDone(tx);
    return records
      .filter(
        (record) =>
          record.kind === "dir" ||
          (record.path !== PROJECT_METADATA_FILE &&
            !record.path.split("/").some((segment) => segment.startsWith("."))),
      )
      .map((record) => ({
        path: record.path,
        size: record.kind === "dir" ? 0 : fileSize(record.content),
        updatedAt: record.updatedAt,
        kind: record.kind ?? "file",
      }))
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  async readFile(id: string, path: string): Promise<string> {
    const normalized = normalizeRelPath(path);
    const db = await openDb();
    const tx = db.transaction(FILES, "readonly");
    const record = await request(
      tx.objectStore(FILES).get(fileKey(id, normalized)) as IDBRequest<FileRecord | undefined>,
    );
    await txDone(tx);
    if (!record) throw new Error(`File not found: ${normalized}`);
    if (record.kind === "dir") throw new Error(`${normalized} is a folder.`);
    return record.content;
  }

  async writeFile(id: string, path: string, content: string): Promise<number> {
    const normalized = normalizeRelPath(path);
    const db = await openDb();
    const now = Date.now();
    const tx = db.transaction([PROJECTS, FILES], "readwrite");
    const existing = await request(
      tx.objectStore(FILES).get(fileKey(id, normalized)) as IDBRequest<FileRecord | undefined>,
    );
    if (!existing) throw new Error(`File not found: ${normalized}`);
    if (existing.kind === "dir") throw new Error(`${normalized} is a folder.`);
    tx.objectStore(FILES).put({
      key: fileKey(id, normalized),
      projectId: id,
      path: normalized,
      content,
      updatedAt: now,
      kind: "file",
    } satisfies FileRecord);
    const project = await request(
      tx.objectStore(PROJECTS).get(id) as IDBRequest<ProjectRecord | undefined>,
    );
    if (project) tx.objectStore(PROJECTS).put({ ...project, updatedAt: now });
    await txDone(tx);
    return now;
  }

  async createEntry(
    id: string,
    path: string,
    kind: "file" | "dir",
    content = "",
  ): Promise<void> {
    const normalized = normalizeRelPath(path);
    const db = await openDb();
    const now = Date.now();
    const tx = db.transaction([PROJECTS, FILES], "readwrite");
    const fileStore = tx.objectStore(FILES);
    const exists = await request(fileStore.getKey(fileKey(id, normalized)));
    if (exists !== undefined) throw new Error(`${baseName(normalized)} already exists.`);
    fileStore.put({
      key: fileKey(id, normalized),
      projectId: id,
      path: normalized,
      content: kind === "file" ? content : "",
      updatedAt: now,
      kind,
    } satisfies FileRecord);
    const project = await request(
      tx.objectStore(PROJECTS).get(id) as IDBRequest<ProjectRecord | undefined>,
    );
    if (project) tx.objectStore(PROJECTS).put({ ...project, updatedAt: now });
    await txDone(tx);
  }

  async renameEntry(id: string, path: string, newName: string): Promise<string> {
    const normalized = normalizeRelPath(path);
    const trimmed = newName.trim();
    if (!trimmed) throw new Error("Name cannot be empty.");
    if (/[/\\]/.test(trimmed)) throw new Error("Name cannot contain slashes.");
    const parent = parentPath(normalized);
    const next = joinRel(parent || ".", trimmed);
    if (next === normalized) return normalized;

    const db = await openDb();
    const tx = db.transaction([PROJECTS, FILES], "readwrite");
    const store = tx.objectStore(FILES);
    const records = await request(store.index("projectId").getAll(id) as IDBRequest<FileRecord[]>);
    const affected = records.filter(
      (record) => record.path === normalized || record.path.startsWith(`${normalized}/`),
    );
    if (affected.length === 0) throw new Error("That file or folder no longer exists.");
    const collision = records.find(
      (record) =>
        record.path === next &&
        record.path !== normalized,
    );
    if (collision) throw new Error(`${trimmed} already exists.`);
    const now = Date.now();
    for (const record of affected) {
      store.delete(record.key);
      const migrated = `${next}${record.path.slice(normalized.length)}`;
      store.put({
        ...record,
        key: fileKey(id, migrated),
        path: migrated,
        updatedAt: now,
      } satisfies FileRecord);
    }
    const project = await request(
      tx.objectStore(PROJECTS).get(id) as IDBRequest<ProjectRecord | undefined>,
    );
    if (project) tx.objectStore(PROJECTS).put({ ...project, updatedAt: now });
    await txDone(tx);
    return next;
  }

  async deleteEntry(id: string, path: string): Promise<void> {
    const normalized = normalizeRelPath(path);
    const db = await openDb();
    const tx = db.transaction([PROJECTS, FILES], "readwrite");
    const store = tx.objectStore(FILES);
    const records = await request(store.index("projectId").getAll(id) as IDBRequest<FileRecord[]>);
    const affected = records.filter(
      (record) => record.path === normalized || record.path.startsWith(`${normalized}/`),
    );
    if (affected.length === 0) {
      throw new Error("That file or folder no longer exists.");
    }
    for (const record of affected) store.delete(record.key);
    const project = await request(
      tx.objectStore(PROJECTS).get(id) as IDBRequest<ProjectRecord | undefined>,
    );
    if (project) tx.objectStore(PROJECTS).put({ ...project, updatedAt: Date.now() });
    await txDone(tx);
  }

  async exportProject(id: string, name: string): Promise<ExportResult> {
    try {
      const files = await this.listFiles(id);
      const exportable = files.filter(
        (file) =>
          file.kind === "file" &&
          file.path !== PROJECT_METADATA_FILE &&
          !file.path.split("/").some((segment) => segment.startsWith(".")),
      );
      if (exportable.length === 0) {
        return { ok: false, error: "This project has no files to export." };
      }
      const encoder = new TextEncoder();
      const entries = [];
      for (const file of exportable) {
        const content = await this.readFile(id, file.path);
        entries.push({ path: file.path, data: encoder.encode(content) });
      }
      const zip = createZip(entries);
      const bytes = new Uint8Array(zip);
      const blob = new Blob([bytes.buffer], { type: "application/zip" });
      const url = URL.createObjectURL(blob);
      const filename = `${name.replace(/[^\w.-]+/g, "-").toLowerCase() || "forge-project"}.zip`;
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      return { ok: true, destination: filename, filesWritten: entries.length };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }
}
