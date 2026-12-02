import { invoke } from "@tauri-apps/api/core";
import type {
  ExportResult,
  FileEntry,
  NewProjectInput,
  ProjectSummary,
} from "../types";
import type { ForgeStorage } from "./index";

export class TauriStorage implements ForgeStorage {
  readonly kind = "tauri" as const;
  readonly label = "Device storage (app private directory)";

  listProjects(): Promise<ProjectSummary[]> {
    return invoke<ProjectSummary[]>("list_projects");
  }

  createProject(input: NewProjectInput): Promise<ProjectSummary> {
    return invoke<ProjectSummary>("create_project", { input });
  }

  renameProject(id: string, name: string): Promise<ProjectSummary> {
    return invoke<ProjectSummary>("rename_project", { id, name });
  }

  deleteProject(id: string): Promise<void> {
    return invoke<void>("delete_project", { id });
  }

  listFiles(id: string): Promise<FileEntry[]> {
    return invoke<FileEntry[]>("list_files", { id });
  }

  readFile(id: string, path: string): Promise<string> {
    return invoke<string>("read_file", { id, path });
  }

  writeFile(id: string, path: string, content: string): Promise<number> {
    return invoke<number>("write_file", { id, path, content });
  }

  createEntry(
    id: string,
    path: string,
    kind: "file" | "dir",
    content?: string,
  ): Promise<void> {
    return invoke<void>("create_entry", { id, path, kind, content: content ?? "" });
  }

  renameEntry(id: string, path: string, newName: string): Promise<string> {
    return invoke<string>("rename_entry", { id, path, newName });
  }

  deleteEntry(id: string, path: string): Promise<void> {
    return invoke<void>("delete_entry", { id, path });
  }

  exportProject(id: string, name: string): Promise<ExportResult> {
    return invoke<ExportResult>("export_project", { id, name });
  }
}
