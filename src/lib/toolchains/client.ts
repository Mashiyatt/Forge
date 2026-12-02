import { invoke } from "@tauri-apps/api/core";
import { isTauriRuntime } from "../storage";
import { CATALOG, guessHostPlatform, type CatalogEntry } from "./catalog";

export interface InstalledToolchain {
  id: string;
  label: string;
  version: string;
  path: string;
  languages: string[];
  binaries: Record<string, string>;
  size: number;
}

export interface DetectedTool {
  name: string;
  path: string;
  kind: string;
}

export interface ToolchainsOverview {
  hostPlatform: string;
  catalog: CatalogEntry[];
  installed: InstalledToolchain[];
  detected: DetectedTool[];
  buildAvailable: boolean;
  notes: string[];
  backend: "tauri" | "web";
}

export interface BuildStepResult {
  label: string;
  command: string[];
  exitCode: number | null;
  timedOut: boolean;
  stdout: string;
  stderr: string;
}

export interface BuildResult {
  ok: boolean;
  message: string;
  steps: BuildStepResult[];
  artifact: string | null;
  output: string;
}

export interface RunResult {
  ok: boolean;
  message: string;
  command: string[];
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
}

export function webOverview(): ToolchainsOverview {
  return {
    hostPlatform: guessHostPlatform(),
    catalog: CATALOG,
    installed: [],
    detected: [],
    buildAvailable: false,
    notes: [],
    backend: "web",
  };
}

export async function loadToolchains(): Promise<ToolchainsOverview> {
  if (!isTauriRuntime()) return webOverview();
  const overview = await invoke<ToolchainsOverview>("toolchains_overview");
  return { ...overview, backend: "tauri" };
}

export async function installToolchain(id: string): Promise<InstalledToolchain> {
  if (!isTauriRuntime()) throw new Error("Toolchain installation needs the device backend.");
  return invoke<InstalledToolchain>("toolchain_install", { id });
}

export async function removeToolchain(id: string): Promise<void> {
  if (!isTauriRuntime()) throw new Error("Toolchain removal needs the device backend.");
  return invoke<void>("toolchain_remove", { id });
}

export async function buildProject(id: string): Promise<BuildResult> {
  if (!isTauriRuntime()) throw new Error("Native builds need the device backend.");
  return invoke<BuildResult>("project_build", { id });
}

export async function runProject(id: string): Promise<RunResult> {
  if (!isTauriRuntime()) throw new Error("Running a project needs the device backend.");
  return invoke<RunResult>("project_run", { id });
}
