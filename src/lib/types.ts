export type ProjectType = "web" | "native" | "code";

export type TemplateId = "web-blank" | "web-landing" | "native-hello" | "code-c";

export interface ProjectSummary {
  id: string;
  name: string;
  type: ProjectType;
  template: TemplateId;
  createdAt: number;
  updatedAt: number;
}

export interface FileEntry {
  path: string;
  size: number;
  updatedAt: number;
  kind: "file" | "dir";
}

export interface FileNode {
  name: string;
  path: string;
  kind: "file" | "dir";
  children?: FileNode[];
}

export interface NewProjectInput {
  name: string;
  type: ProjectType;
  template: TemplateId;
  files: { path: string; content: string }[];
}

export interface ExportResult {
  ok: boolean;
  destination?: string;
  filesWritten?: number;
  cancelled?: boolean;
  error?: string;
}

export type ThemeName = "dark" | "light";

export type PreviewMode = "web" | "native";

export type Screen = "home" | "projects" | "editor" | "preview" | "toolchains" | "settings";

export interface Settings {
  theme: ThemeName;
  fontSize: number;
  tabSize: number;
  autoRefresh: boolean;
  defaultPreview: PreviewMode;
  confirmDelete: boolean;
  accessoryBar: boolean;
}

export interface OpenTab {
  path: string;
  content: string;
  saved: string;
  cursor: { anchor: number; head: number };
  scrollTop: number;
  scrollLeft: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  fontSize: 15,
  tabSize: 2,
  autoRefresh: true,
  defaultPreview: "web",
  confirmDelete: true,
  accessoryBar: true,
};
