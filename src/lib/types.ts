/** Shared domain types for Forge. */

export type ProjectType = "web" | "native" | "code";

export type TemplateId = "web-blank" | "web-landing" | "native-hello" | "code-c";

export interface Project {
  id: string;
  name: string;
  type: ProjectType;
  template: TemplateId;
  createdAt: number;
  updatedAt: number;
  files: Record<string, string>;
  entry?: string;
  runCommand?: string;
  buildCommand?: string;
  previewUrl?: string;
}

export interface FileEntry {
  path: string;
  content: string;
  language?: string;
  dirty?: boolean;
}

export interface DirEntry {
  path: string;
  name: string;
  type: "file" | "dir";
  children?: DirEntry[];
}

export interface BuildPlan {
  command: string;
  args: string[];
  env?: Record<string, string>;
  cwd?: string;
}

export interface RunResult {
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
}

export type Backend = "tauri" | "web";

export interface ForgeState {
  projects: Project[];
  activeProjectId: string | null;
  openTabs: string[];
  activeTab: string | null;
  files: Record<string, FileEntry>;
  fileTree: DirEntry[];
  collapsedDirs: Set<string>;
  dirtyPaths: Set<string>;
  backend: Backend;
  nativePreview: boolean;
  theme: "light" | "dark";
}
