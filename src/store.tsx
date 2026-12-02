import {
  createContext,
  useContext,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { fileSize } from "./lib/format";
import { buildFileTree, normalizeRelPath } from "./lib/paths";
import { applyTheme, loadSettings, saveSettings } from "./lib/settings";
import { getStorage, type ForgeStorage } from "./lib/storage";
import { PROJECT_METADATA_FILE, templateById } from "./lib/templates";
import type {
  FileEntry,
  FileNode,
  OpenTab,
  ProjectSummary,
  Screen,
  Settings,
  TemplateId,
} from "./lib/types";

export type WorkspaceMode = "code" | "web" | "native";

export interface Toast {
  id: number;
  message: string;
  kind: "info" | "error" | "success";
}

export interface ForgeState {
  booted: boolean;
  bootError: string | null;
  screen: Screen;
  projects: ProjectSummary[];
  activeProjectId: string | null;
  files: FileEntry[];
  tabs: OpenTab[];
  activeTabPath: string | null;
  settings: Settings;
  mode: WorkspaceMode;
  explorerOpen: boolean;
  busy: string | null;
  lastSavedAt: number | null;
  previewNonce: number;
  previewPending: boolean;
  toasts: Toast[];
  nativeLog: string[];
  storageLabel: string;
}

export interface CreateProjectOptions {
  name: string;
  template: TemplateId;
}

const LAST_PROJECT_KEY = "forge.lastProjectId";

function initialState(storage: ForgeStorage): ForgeState {
  return {
    booted: false,
    bootError: null,
    screen: "home",
    projects: [],
    activeProjectId: null,
    files: [],
    tabs: [],
    activeTabPath: null,
    settings: loadSettings(),
    mode: "code",
    explorerOpen: false,
    busy: null,
    lastSavedAt: null,
    previewNonce: 0,
    previewPending: false,
    toasts: [],
    nativeLog: [],
    storageLabel: storage.label,
  };
}

export function isTabDirty(tab: OpenTab): boolean {
  return tab.content !== tab.saved;
}

export class ForgeStore {
  private state: ForgeState;
  private listeners = new Set<() => void>();
  private storage: ForgeStorage;
  private flushers = new Map<string, () => void>();
  private previewTimer: ReturnType<typeof setTimeout> | null = null;
  private toastCounter = 0;

  constructor(storage: ForgeStorage = getStorage()) {
    this.storage = storage;
    this.state = initialState(storage);
  }

  getState = (): ForgeState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private patch(partial: Partial<ForgeState>): void {
    this.state = { ...this.state, ...partial };
    for (const listener of this.listeners) listener();
  }

  private activeProject(): ProjectSummary | undefined {
    return this.state.projects.find((project) => project.id === this.state.activeProjectId);
  }

  projectName(): string {
    return this.activeProject()?.name ?? "Project";
  }

  toast(message: string, kind: Toast["kind"] = "info"): void {
    this.toastCounter += 1;
    const toast: Toast = { id: this.toastCounter, message, kind };
    const toasts = [...this.state.toasts, toast].slice(-3);
    this.patch({ toasts });
    setTimeout(() => this.dismissToast(toast.id), kind === "error" ? 6000 : 3200);
  }

  dismissToast(id: number): void {
    this.patch({ toasts: this.state.toasts.filter((toast) => toast.id !== id) });
  }

  async boot(): Promise<void> {
    applyTheme(this.state.settings.theme);
    try {
      const projects = await this.storage.listProjects();
      this.patch({ projects });
      const lastId = localStorage.getItem(LAST_PROJECT_KEY);
      const restore = projects.find((project) => project.id === lastId) ?? null;
      if (restore) {
        await this.openProject(restore.id, { silent: true });
      }
      this.patch({ booted: true });
    } catch (error) {
      this.patch({
        booted: true,
        bootError: error instanceof Error ? error.message : String(error),
      });
    }
  }

  navigate(screen: Screen): void {
    this.patch({ screen });
    if (screen !== "editor") this.patch({ explorerOpen: false });
  }

  setMode(mode: WorkspaceMode): void {
    if (mode === this.state.mode) return;
    this.flushAll();
    this.patch({ mode, explorerOpen: false, previewPending: false });
    if (mode !== "code" && this.state.settings.autoRefresh) {
      this.patch({ previewNonce: this.state.previewNonce + 1 });
    }
  }

  toggleExplorer(open?: boolean): void {
    this.patch({ explorerOpen: open ?? !this.state.explorerOpen });
  }

  get fileTree(): FileNode[] {
    return buildFileTree(this.state.files.map((file) => file.path));
  }

  async refreshProjects(): Promise<void> {
    const projects = await this.storage.listProjects();
    this.patch({ projects });
  }

  async openProject(id: string, options: { silent?: boolean } = {}): Promise<void> {
    this.flushAll();
    this.patch({ busy: "Opening project" });
    try {
      const [files, projects] = await Promise.all([
        this.storage.listFiles(id),
        this.storage.listProjects(),
      ]);
      const project = projects.find((candidate) => candidate.id === id);
      if (!project) throw new Error("This project no longer exists.");
      this.patch({
        activeProjectId: id,
        projects,
        files,
        tabs: [],
        activeTabPath: null,
        mode: options.silent ? this.state.mode : "code",
        screen: options.silent ? this.state.screen : "editor",
        lastSavedAt: null,
      });
      localStorage.setItem(LAST_PROJECT_KEY, id);
      const preferred = this.pickEntryFile(files, project.type);
      if (preferred) await this.openFile(preferred);
    } catch (error) {
      this.toast(error instanceof Error ? error.message : String(error), "error");
    } finally {
      this.patch({ busy: null });
    }
  }

  private pickEntryFile(files: FileEntry[], type: ProjectSummary["type"]): string | null {
    const paths = files.filter((file) => file.kind !== "dir").map((file) => file.path);
    const candidates =
      type === "web"
        ? ["index.html"]
        : type === "native"
          ? ["screen.forgeui", "ui.json"]
          : ["src/main.c", "main.c", "src/main.py", "main.py", "src/main.rs", "main.rs"];
    for (const candidate of candidates) {
      if (paths.includes(candidate)) return candidate;
    }
    const fallback =
      type === "web"
        ? paths.find((path) => path.endsWith(".html"))
        : type === "native"
          ? paths.find((path) => path.endsWith(".forgeui") || path.endsWith(".json"))
          : paths.find((path) => ["c", "py", "rs"].some((suffix) => path.endsWith(`.${suffix}`)));
    return fallback ?? null;
  }

  async createProject(options: CreateProjectOptions): Promise<void> {
    const name = options.name.trim();
    if (!name) {
      this.toast("Give the project a name.", "error");
      return;
    }
    const template = templateById(options.template);
    this.patch({ busy: "Creating project" });
    try {
      const project = await this.storage.createProject({
        name,
        type: template.type,
        template: template.id,
        files: template.files,
      });
      await this.refreshProjects();
      await this.openProject(project.id);
      this.patch({ mode: "code", previewNonce: this.state.previewNonce + 1 });
      this.toast(`Created ${project.name}`, "success");
    } catch (error) {
      this.toast(error instanceof Error ? error.message : String(error), "error");
    } finally {
      this.patch({ busy: null });
    }
  }

  async renameProject(id: string, name: string): Promise<boolean> {
    try {
      await this.storage.renameProject(id, name);
      await this.refreshProjects();
      this.toast("Project renamed", "success");
      return true;
    } catch (error) {
      this.toast(error instanceof Error ? error.message : String(error), "error");
      return false;
    }
  }

  async deleteProject(id: string): Promise<boolean> {
    this.patch({ busy: "Deleting project" });
    try {
      await this.storage.deleteProject(id);
      if (this.state.activeProjectId === id) {
        this.patch({
          activeProjectId: null,
          tabs: [],
          activeTabPath: null,
          files: [],
          screen: "projects",
        });
        localStorage.removeItem(LAST_PROJECT_KEY);
      }
      await this.refreshProjects();
      this.toast("Project deleted", "success");
      return true;
    } catch (error) {
      this.toast(error instanceof Error ? error.message : String(error), "error");
      return false;
    } finally {
      this.patch({ busy: null });
    }
  }

  private async refreshFiles(): Promise<void> {
    const id = this.state.activeProjectId;
    if (!id) return;
    const files = await this.storage.listFiles(id);
    this.patch({ files });
  }

  async refreshProjectFiles(): Promise<void> {
    await this.refreshFiles();
  }

  async openFile(path: string): Promise<void> {
    const existing = this.state.tabs.find((tab) => tab.path === path);
    if (existing) {
      this.patch({ activeTabPath: path });
      return;
    }
    const id = this.state.activeProjectId;
    if (!id) return;
    try {
      const content = await this.storage.readFile(id, path);
      const tab: OpenTab = {
        path,
        content,
        saved: content,
        cursor: { anchor: 0, head: 0 },
        scrollTop: 0,
        scrollLeft: 0,
      };
      this.patch({
        tabs: [...this.state.tabs, tab],
        activeTabPath: path,
        explorerOpen: false,
      });
    } catch (error) {
      this.toast(error instanceof Error ? error.message : String(error), "error");
    }
  }

  activateTab(path: string): void {
    if (path === this.state.activeTabPath) return;
    this.flushAll();
    this.patch({ activeTabPath: path });
  }

  closeTab(path: string): void {
    const index = this.state.tabs.findIndex((tab) => tab.path === path);
    if (index < 0) return;
    const tabs = this.state.tabs.filter((tab) => tab.path !== path);
    let activeTabPath = this.state.activeTabPath;
    if (activeTabPath === path) {
      activeTabPath = tabs[Math.min(index, tabs.length - 1)]?.path ?? null;
    }
    this.patch({ tabs, activeTabPath });
  }

  updateBuffer(path: string, content: string): void {
    const current = this.state.tabs.find((tab) => tab.path === path);
    if (!current || current.content === content) return;
    const tabs = this.state.tabs.map((tab) =>
      tab.path === path ? { ...tab, content } : tab,
    );
    this.patch({ tabs });
    this.schedulePreview();
  }

  setTabCursor(path: string, cursor: { anchor: number; head: number }): void {
    const current = this.state.tabs.find((tab) => tab.path === path);
    if (!current) return;
    if (current.cursor.anchor === cursor.anchor && current.cursor.head === cursor.head) return;
    const tabs = this.state.tabs.map((tab) => (tab.path === path ? { ...tab, cursor } : tab));
    this.patch({ tabs });
  }

  setTabScroll(path: string, scrollTop: number, scrollLeft: number): void {
    const tabs = this.state.tabs.map((tab) =>
      tab.path === path ? { ...tab, scrollTop, scrollLeft } : tab,
    );
    this.patch({ tabs });
  }

  registerFlush(path: string, flusher: () => void): () => void {
    this.flushers.set(path, flusher);
    return () => {
      if (this.flushers.get(path) === flusher) this.flushers.delete(path);
    };
  }

  flush(path?: string): void {
    if (path) this.flushers.get(path)?.();
    else this.flushAll();
  }

  flushAll(): void {
    for (const flusher of this.flushers.values()) flusher();
  }

  async saveActive(): Promise<void> {
    if (this.state.activeTabPath) await this.saveFile(this.state.activeTabPath);
  }

  async saveFile(path: string): Promise<boolean> {
    const id = this.state.activeProjectId;
    if (!id) return false;
    this.flushers.get(path)?.();
    const tab = this.state.tabs.find((candidate) => candidate.path === path);
    if (!tab) return false;
    try {
      const timestamp = await this.storage.writeFile(id, path, tab.content);
      this.patch({
        tabs: this.state.tabs.map((candidate) =>
          candidate.path === path
            ? { ...candidate, saved: candidate.content }
            : candidate,
        ),
        lastSavedAt: timestamp,
        files: this.state.files.map((file) =>
          file.path === path ? { ...file, size: fileSize(tab.content), updatedAt: timestamp } : file,
        ),
      });
      this.schedulePreview();
      return true;
    } catch (error) {
      this.toast(error instanceof Error ? error.message : String(error), "error");
      return false;
    }
  }

  async createEntry(path: string, kind: "file" | "dir", content = ""): Promise<boolean> {
    const id = this.state.activeProjectId;
    if (!id) return false;
    try {
      const normalized = normalizeRelPath(path);
      await this.storage.createEntry(id, normalized, kind, content);
      await this.refreshFiles();
      if (kind === "file") await this.openFile(normalized);
      this.toast(`${kind === "file" ? "File" : "Folder"} created`, "success");
      return true;
    } catch (error) {
      this.toast(error instanceof Error ? error.message : String(error), "error");
      return false;
    }
  }

  async renameEntry(path: string, newName: string): Promise<boolean> {
    const id = this.state.activeProjectId;
    if (!id) return false;
    this.flushAll();
    try {
      const next = await this.storage.renameEntry(id, path, newName);
      const remap = (candidate: string) =>
        candidate === path
          ? next
          : candidate.startsWith(`${path}/`)
            ? `${next}${candidate.slice(path.length)}`
            : candidate;
      this.patch({
        tabs: this.state.tabs.map((tab) => ({ ...tab, path: remap(tab.path) })),
        activeTabPath: this.state.activeTabPath ? remap(this.state.activeTabPath) : null,
      });
      await this.refreshFiles();
      this.schedulePreview();
      this.toast("Renamed", "success");
      return true;
    } catch (error) {
      this.toast(error instanceof Error ? error.message : String(error), "error");
      return false;
    }
  }

  async deleteEntry(path: string): Promise<boolean> {
    const id = this.state.activeProjectId;
    if (!id) return false;
    try {
      await this.storage.deleteEntry(id, path);
      const remaining = this.state.tabs.filter(
        (tab) => tab.path !== path && !tab.path.startsWith(`${path}/`),
      );
      const activeTabPath =
        this.state.activeTabPath &&
        remaining.some((tab) => tab.path === this.state.activeTabPath)
          ? this.state.activeTabPath
          : (remaining[remaining.length - 1]?.path ?? null);
      this.patch({ tabs: remaining, activeTabPath });
      await this.refreshFiles();
      this.schedulePreview();
      this.toast("Deleted", "success");
      return true;
    } catch (error) {
      this.toast(error instanceof Error ? error.message : String(error), "error");
      return false;
    }
  }

  schedulePreview(): void {
    if (!this.state.settings.autoRefresh) return;
    if (this.state.mode === "code") {
      this.patch({ previewPending: true });
      return;
    }
    if (this.previewTimer) clearTimeout(this.previewTimer);
    this.patch({ previewPending: true });
    this.previewTimer = setTimeout(() => {
      this.previewTimer = null;
      this.patch({
        previewNonce: this.state.previewNonce + 1,
        previewPending: false,
      });
    }, 900);
  }

  refreshPreview(): void {
    if (this.previewTimer) {
      clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
    this.patch({
      previewNonce: this.state.previewNonce + 1,
      previewPending: false,
    });
  }

  updateSettings(partial: Partial<Settings>): void {
    const settings = { ...this.state.settings, ...partial };
    if (partial.theme) applyTheme(partial.theme);
    saveSettings(settings);
    this.patch({ settings });
  }

  hasDirtyTabs(): boolean {
    return this.state.tabs.some(isTabDirty);
  }

  dirtyTabPaths(): string[] {
    return this.state.tabs.filter(isTabDirty).map((tab) => tab.path);
  }

  async exportActiveProject(): Promise<void> {
    const project = this.activeProject();
    if (project) await this.exportProject(project);
  }

  async exportProject(project: ProjectSummary): Promise<void> {
    if (project.id === this.state.activeProjectId) this.flushAll();
    this.patch({ busy: "Exporting project" });
    try {
      const result = await this.storage.exportProject(project.id, project.name);
      if (result.cancelled) {
        this.toast("Export cancelled", "info");
      } else if (result.ok) {
        this.toast(
          `Exported ${result.filesWritten ?? 0} files to ${result.destination ?? "your device"}`,
          "success",
        );
      } else {
        this.toast(result.error ?? "Export failed.", "error");
      }
    } catch (error) {
      this.toast(error instanceof Error ? error.message : String(error), "error");
    } finally {
      this.patch({ busy: null });
    }
  }

  logNativeEvent(message: string): void {
    const stamp = new Date().toLocaleTimeString();
    this.patch({
      nativeLog: [`${stamp}  ${message}`, ...this.state.nativeLog].slice(0, 20),
    });
  }

  clearNativeLog(): void {
    this.patch({ nativeLog: [] });
  }

  entryForPreview(): string | null {
    const project = this.activeProject();
    if (!project || project.type === "code") return null;
    const active = this.state.activeTabPath;
    const files = this.state.files
      .filter((file) => file.kind !== "dir")
      .map((file) => file.path);
    if (project.type === "web") {
      if (active && files.includes(active) && active.endsWith(".html")) return active;
      if (files.includes("index.html")) return "index.html";
      return files.find((path) => path.endsWith(".html")) ?? null;
    }
    if (active && files.includes(active) && (active.endsWith(".forgeui") || active.endsWith(".json"))) {
      return active;
    }
    if (files.includes("screen.forgeui")) return "screen.forgeui";
    return files.find((path) => path.endsWith(".forgeui") || path.endsWith(".json")) ?? null;
  }

  async readEntry(path: string): Promise<string | null> {
    const id = this.state.activeProjectId;
    if (!id) return null;
    const openTab = this.state.tabs.find((tab) => tab.path === path);
    if (openTab) return openTab.content;
    try {
      return await this.storage.readFile(id, path);
    } catch {
      return null;
    }
  }

  async snapshotProject(): Promise<{ files: Map<string, string>; entry: string | null }> {
    const id = this.state.activeProjectId;
    const entry = this.entryForPreview();
    if (!id) return { files: new Map(), entry };
    const files = new Map<string, string>();
    for (const file of this.state.files) {
      if (file.kind === "dir" || file.path === PROJECT_METADATA_FILE) continue;
      const openTab = this.state.tabs.find((tab) => tab.path === file.path);
      if (openTab) {
        files.set(file.path, openTab.content);
        continue;
      }
      try {
        files.set(file.path, await this.storage.readFile(id, file.path));
      } catch {
        // Skip files that disappeared between listing and reading.
      }
    }
    for (const tab of this.state.tabs) {
      if (!files.has(tab.path)) files.set(tab.path, tab.content);
    }
    return { files, entry };
  }
}

const StoreContext = createContext<ForgeStore | null>(null);

export function StoreProvider({
  store,
  children,
}: {
  store: ForgeStore;
  children: ReactNode;
}) {
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
}

export function useStore(): ForgeStore {
  const store = useContext(StoreContext);
  if (!store) throw new Error("StoreProvider is missing");
  return store;
}

export function useForgeState(): ForgeState {
  const store = useStore();
  return useSyncExternalStore(store.subscribe, store.getState, store.getState);
}
