import { useMemo, useRef, useState } from "react";
import { isTabDirty, useForgeState, useStore, type WorkspaceMode } from "../store";
import { languageForPath } from "../lib/paths";
import { relativeTime } from "../lib/format";
import { AccessoryBar } from "./AccessoryBar";
import { CodeEditor } from "./CodeEditor";
import { EditorTabs } from "./EditorTabs";
import { Explorer } from "./Explorer";
import { NativePreview } from "./NativePreview";
import { WebPreview } from "./WebPreview";
import { useMediaQuery } from "./hooks";
import {
  CodeIcon,
  FolderIcon,
  LayersIcon,
  MoreIcon,
  PreviewIcon,
  SaveIcon,
  SearchIcon,
  DownloadIcon,
  CloseIcon,
} from "./Icons";
import { Button, Dialog, EmptyState, IconButton, Menu, Segmented, type MenuItem } from "./ui";
import { NewProjectDialog } from "./NewProjectDialog";
import { openFind } from "./editorBridge";

function cursorPosition(content: string, position: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(position, content.length));
  const before = content.slice(0, clamped);
  const lines = before.split("\n");
  return { line: lines.length, column: (lines[lines.length - 1]?.length ?? 0) + 1 };
}

export function EditorScreen() {
  const store = useStore();
  const state = useForgeState();
  const project = state.projects.find((candidate) => candidate.id === state.activeProjectId);
  const activeTab = state.tabs.find((tab) => tab.path === state.activeTabPath) ?? null;
  const wide = useMediaQuery("(min-width: 900px)");
  const [focused, setFocused] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [ratio, setRatio] = useState(0.56);
  const [dragging, setDragging] = useState(false);
  const draggingRef = useRef(false);
  const [showNewProject, setShowNewProject] = useState(false);
  const [confirmCloseAll, setConfirmCloseAll] = useState(false);
  const splitRef = useRef<HTMLDivElement>(null);
  const dirty = state.tabs.filter(isTabDirty);

  const modeOptions: { value: WorkspaceMode; label: string; icon: React.ReactNode; title: string }[] = [
    { value: "code", label: "Code", icon: <CodeIcon size={14} />, title: "Code editor" },
    { value: "web", label: "Web", icon: <PreviewIcon size={14} />, title: "Web preview" },
    { value: "native", label: "UI", icon: <LayersIcon size={14} />, title: "Native-style preview" },
  ];

  const workspaceMenu = useMemo<MenuItem[]>(() => {
    const items: MenuItem[] = [
      { label: "Save", icon: <SaveIcon size={15} />, onSelect: () => void store.saveActive() },
      { label: "Find in file", icon: <SearchIcon size={15} />, onSelect: () => openFind() },
      { label: "Export website", icon: <DownloadIcon size={15} />, onSelect: () => void store.exportActiveProject() },
    ];
    if (state.tabs.length > 0) {
      items.push({
        label: "Close all tabs",
        icon: <CloseIcon size={15} />,
        separatorBefore: true,
        onSelect: () => {
          if (dirty.length > 0) setConfirmCloseAll(true);
          else state.tabs.forEach((tab) => store.closeTab(tab.path));
        },
      });
    }
    return items;
  }, [dirty.length, state.tabs, store]);

  if (!project) {
    return (
      <div className="screen">
        <div className="screen-scroll">
          <EmptyState
            icon={<FolderIcon size={34} />}
            title="No project open"
            actions={
              <>
                <Button variant="primary" onClick={() => store.navigate("projects")}>
                  Open projects
                </Button>
                <Button onClick={() => setShowNewProject(true)}>New project</Button>
              </>
            }
          >
            Pick a project to start editing, or create a new one. Forge keeps projects on this
            device.
          </EmptyState>
        </div>
        {showNewProject ? <NewProjectDialog onClose={() => setShowNewProject(false)} /> : null}
      </div>
    );
  }

  const cursor = activeTab
    ? cursorPosition(activeTab.content, activeTab.cursor.head)
    : { line: 1, column: 1 };
  const dirtyActive = activeTab ? isTabDirty(activeTab) : false;
  const showEditor = wide || state.mode === "code";
  const showPreview = state.mode !== "code";

  return (
    <div className="workspace">
      {!wide ? (
        state.explorerOpen ? (
          <>
            <button
              type="button"
              className="explorer-scrim"
              aria-label="Close file panel"
              onClick={() => store.toggleExplorer(false)}
            />
            <Explorer />
          </>
        ) : null
      ) : (
        <Explorer />
      )}

      <div className="editor-area">
        <div className="workspace-bar">
          {!wide ? (
            <IconButton
              label="Project files"
              active={state.explorerOpen}
              onClick={() => store.toggleExplorer()}
            >
              <FolderIcon size={18} />
            </IconButton>
          ) : null}
          <div className="title">
            <strong>{project.name}</strong>
            <span>{activeTab?.path ?? "No file open"}</span>
          </div>
          <Segmented
            label="Workspace view"
            value={state.mode}
            options={modeOptions}
            onChange={(mode) => store.setMode(mode)}
          />
          <IconButton
            label="Save file"
            onClick={() => void store.saveActive()}
            disabled={!activeTab}
            active={dirtyActive}
          >
            <SaveIcon size={18} />
          </IconButton>
          <IconButton
            label="More actions"
            onClick={(event) => {
              const rect = event.currentTarget.getBoundingClientRect();
              setMenu({ x: rect.right - 180, y: rect.bottom + 4 });
            }}
          >
            <MoreIcon size={18} />
          </IconButton>
        </div>

        <EditorTabs />

        <div
          className="editor-body"
          ref={splitRef}
          style={{ display: "flex", flex: 1, minHeight: 0, minWidth: 0 }}
        >
          {showEditor ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                minWidth: 0,
                minHeight: 0,
                flex: showPreview && wide ? `0 0 ${(ratio * 100).toFixed(2)}%` : 1,
              }}
            >
              {activeTab ? (
                <>
                  <CodeEditor
                    projectId={project.id}
                    onFocusChange={setFocused}
                  />
                  {focused && state.settings.accessoryBar ? <AccessoryBar /> : null}
                  <div className="statusbar">
                    <span className="mono mono-truncate">{activeTab.path}</span>
                    <span>{languageForPath(activeTab.path).toUpperCase()}</span>
                    <span>
                      Ln {cursor.line}, Col {cursor.column}
                    </span>
                    <span className="grow" />
                    <span className={dirtyActive ? "status-dirty" : ""}>
                      {dirtyActive ? "Unsaved changes" : "Saved"}
                    </span>
                    {state.lastSavedAt ? (
                      <span>{relativeTime(state.lastSavedAt)}</span>
                    ) : null}
                  </div>
                </>
              ) : (
                <div
                  style={{
                    flex: 1,
                    display: "grid",
                    placeItems: "center",
                    padding: 24,
                    background: "var(--surface)",
                  }}
                >
                  <div style={{ textAlign: "center", maxWidth: 320 }}>
                    <p style={{ color: "var(--text-dim)", fontSize: 13, margin: "0 0 14px" }}>
                      No file is open in the editor.
                    </p>
                    <div className="hero-actions" style={{ justifyContent: "center" }}>
                      <Button onClick={() => store.toggleExplorer(true)}>Browse files</Button>
                      <Button variant="primary" onClick={() => store.setMode("web")}>
                        Open preview
                      </Button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : null}

          {showPreview && wide ? (
            <div
              className={`splitter ${dragging ? "active" : ""}`}
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize editor and preview"
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                draggingRef.current = true;
                setDragging(true);
              }}
              onPointerMove={(event) => {
                if (!draggingRef.current) return;
                const rect = splitRef.current?.getBoundingClientRect();
                if (!rect || rect.width === 0) return;
                const next = (event.clientX - rect.left) / rect.width;
                setRatio(Math.min(0.82, Math.max(0.22, next)));
              }}
              onPointerUp={() => {
                draggingRef.current = false;
                setDragging(false);
              }}
              onPointerCancel={() => {
                draggingRef.current = false;
                setDragging(false);
              }}
            />
          ) : null}

          {showPreview ? (
            <div style={{ display: "flex", flex: 1, minWidth: 0, minHeight: 0 }}>
              {state.mode === "web" ? (
                <WebPreview
                  onBackToEditor={!wide ? () => store.setMode("code") : undefined}
                />
              ) : (
                <NativePreview
                  onBackToEditor={!wide ? () => store.setMode("code") : undefined}
                />
              )}
            </div>
          ) : null}
        </div>
      </div>

      {menu ? (
        <Menu x={menu.x} y={menu.y} items={workspaceMenu} onClose={() => setMenu(null)} />
      ) : null}

      {confirmCloseAll ? (
        <Dialog
          title="Close all tabs?"
          description={`${dirty.length} file${dirty.length === 1 ? " has" : "s have"} unsaved changes.`}
          onClose={() => setConfirmCloseAll(false)}
          actions={
            <>
              <Button variant="ghost" onClick={() => setConfirmCloseAll(false)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                onClick={() => {
                  setConfirmCloseAll(false);
                  state.tabs.forEach((tab) => store.closeTab(tab.path));
                  store.toast("Tabs closed without saving", "info");
                }}
              >
                Discard
              </Button>
              <Button
                variant="primary"
                onClick={async () => {
                  setConfirmCloseAll(false);
                  for (const tab of state.tabs) {
                    if (isTabDirty(tab)) await store.saveFile(tab.path);
                  }
                  state.tabs.forEach((tab) => store.closeTab(tab.path));
                }}
              >
                Save all &amp; close
              </Button>
            </>
          }
        >
          <p>Choose whether to save your edits before closing every tab.</p>
        </Dialog>
      ) : null}

    </div>
  );
}
