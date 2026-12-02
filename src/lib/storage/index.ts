import type {
  ExportResult,
  FileEntry,
  NewProjectInput,
  ProjectSummary,
} from "../types";
import { TauriStorage } from "./tauri";
import { WebStorage } from "./web";

export interface ForgeStorage {
  readonly kind: "tauri" | "web";
  readonly label: string;
  listProjects(): Promise<ProjectSummary[]>;
  createProject(input: NewProjectInput): Promise<ProjectSummary>;
  renameProject(id: string, name: string): Promise<ProjectSummary>;
  deleteProject(id: string): Promise<void>;
  listFiles(id: string): Promise<FileEntry[]>;
  readFile(id: string, path: string): Promise<string>;
  writeFile(id: string, path: string, content: string): Promise<number>;
  createEntry(id: string, path: string, kind: "file" | "dir", content?: string): Promise<void>;
  renameEntry(id: string, path: string, newName: string): Promise<string>;
  deleteEntry(id: string, path: string): Promise<void>;
  exportProject(id: string, name: string): Promise<ExportResult>;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

let instance: ForgeStorage | null = null;

export function getStorage(): ForgeStorage {
  if (!instance) {
    instance = isTauriRuntime() ? new TauriStorage() : new WebStorage();
  }
  return instance;
}
