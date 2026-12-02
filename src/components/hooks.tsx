import { useEffect, useState } from "react";
import { useForgeState, useStore } from "../store";
import type { ProjectSummary } from "../lib/types";
import { ConfirmDialog } from "./ui";

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() =>
    typeof window === "undefined" ? false : window.matchMedia(query).matches,
  );
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [query]);
  return matches;
}

export function useProjectOpener() {
  const store = useStore();
  const state = useForgeState();
  const [pending, setPending] = useState<ProjectSummary | null>(null);

  const requestOpen = (project: ProjectSummary) => {
    if (project.id === state.activeProjectId) {
      store.navigate("editor");
      return;
    }
    if (store.hasDirtyTabs()) {
      setPending(project);
      return;
    }
    void store.openProject(project.id);
  };

  const dialog = pending ? (
    <ConfirmDialog
      title="Unsaved changes"
      message={`${store.dirtyTabPaths().length} open file${
        store.dirtyTabPaths().length === 1 ? " has" : "s have"
      } unsaved changes. Opening "${pending.name}" will discard them.`}
      confirmLabel="Discard and open"
      danger
      onConfirm={() => {
        const target = pending;
        setPending(null);
        void store.openProject(target.id);
      }}
      onCancel={() => setPending(null)}
    />
  ) : null;

  return { requestOpen, dialog };
}

export function useUnsavedGuard(): void {
  const store = useStore();
  useEffect(() => {
    const handler = (event: BeforeUnloadEvent) => {
      if (!store.hasDirtyTabs()) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [store]);
}

export function useVisualViewport(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const root = document.documentElement;
    const update = () => {
      root.style.setProperty("--app-height", `${Math.round(viewport.height)}px`);
      const inset = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      root.style.setProperty("--kb-inset", `${Math.round(inset)}px`);
    };
    update();
    viewport.addEventListener("resize", update);
    viewport.addEventListener("scroll", update);
    return () => {
      viewport.removeEventListener("resize", update);
      viewport.removeEventListener("scroll", update);
      root.style.removeProperty("--app-height");
      root.style.removeProperty("--kb-inset");
    };
  }, []);
}
