import { useEffect } from "react";
import { useForgeState, useStore, type WorkspaceMode } from "../store";
import { CodeIcon, CubeIcon, LayersIcon, PreviewIcon, ToolsIcon } from "./Icons";
import { Button, EmptyState, Segmented } from "./ui";
import { NativePreview } from "./NativePreview";
import { WebPreview } from "./WebPreview";

export function PreviewScreen() {
  const store = useStore();
  const state = useForgeState();
  const project = state.projects.find((candidate) => candidate.id === state.activeProjectId);

  useEffect(() => {
    if (store.getState().mode === "code") {
      store.setMode(store.getState().settings.defaultPreview);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!project) {
    return (
      <div className="screen">
        <div className="screen-scroll">
          <EmptyState
            icon={<PreviewIcon size={34} />}
            title="Nothing to preview"
            actions={
              <Button variant="primary" onClick={() => store.navigate("projects")}>
                Open a project
              </Button>
            }
          >
            Open a project first. Web projects render in the system WebView; native-style projects
            render through Forge's JSON layout engine.
          </EmptyState>
        </div>
      </div>
    );
  }

  if (project.type === "code") {
    return (
      <div className="screen">
        <div className="screen-scroll">
          <EmptyState
            icon={<CubeIcon size={34} />}
            title="Native code project"
            actions={
              <Button
                variant="primary"
                icon={<ToolsIcon size={15} />}
                onClick={() => store.navigate("toolchains")}
              >
                Open Tools
              </Button>
            }
          >
            C and C++ projects have no web preview. Build and run them from the Tools screen,
            where the compiler, shared libraries and output are shown.
          </EmptyState>
        </div>
      </div>
    );
  }

  const options: { value: WorkspaceMode; label: string; icon: React.ReactNode }[] = [
    { value: "web", label: "Web", icon: <PreviewIcon size={14} /> },
    { value: "native", label: "Native-style", icon: <LayersIcon size={14} /> },
  ];

  return (
    <div className="screen">
      <div className="screen-header">
        <h1>Preview</h1>
        <span className="mono faint" style={{ fontSize: 11 }}>
          {project.name}
        </span>
        <span className="spacer" />
        <Segmented
          label="Preview engine"
          value={state.mode === "native" ? "native" : "web"}
          options={options}
          onChange={(mode) => store.setMode(mode)}
        />
        <Button
          size="sm"
          variant="ghost"
          icon={<CodeIcon size={15} />}
          onClick={() => {
            store.setMode("code");
            store.navigate("editor");
          }}
        >
          Edit
        </Button>
      </div>
      <div style={{ flex: 1, minHeight: 0, display: "flex" }}>
        {state.mode === "native" ? <NativePreview /> : <WebPreview />}
      </div>
    </div>
  );
}
