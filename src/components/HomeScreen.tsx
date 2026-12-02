import { useState } from "react";
import { useForgeState, useStore } from "../store";
import { relativeTime } from "../lib/format";
import { CodeIcon, CubeIcon, ForgeMark, FolderIcon, LayersIcon, PlusIcon, SparkIcon } from "./Icons";
import { Button, EmptyState } from "./ui";
import { NewProjectDialog } from "./NewProjectDialog";
import { useProjectOpener } from "./hooks";

export function HomeScreen() {
  const store = useStore();
  const state = useForgeState();
  const [showNew, setShowNew] = useState(false);
  const { requestOpen, dialog } = useProjectOpener();
  const recent = [...state.projects].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 4);
  const projectCount = state.projects.length;

  return (
    <div className="screen">
      <div className="screen-scroll">
        <div className="home-hero">
          <div className="home-brand">
            <ForgeMark size={40} />
            <div>
              <h1>Forge</h1>
              <p>Build on your phone. Keep the files.</p>
            </div>
          </div>

          <div className="hero-actions">
            <Button variant="primary" size="lg" icon={<PlusIcon size={17} />} onClick={() => setShowNew(true)}>
              New project
            </Button>
            <Button size="lg" icon={<FolderIcon size={16} />} onClick={() => store.navigate("projects")}>
              Open project
            </Button>
          </div>

          <div className="stat-strip">
            <div className="stat">
              <div className="stat-value">{projectCount.toString().padStart(2, "0")}</div>
              <div className="stat-label">Projects</div>
            </div>
            <div className="stat">
              <div className="stat-value">{state.tabs.length.toString().padStart(2, "0")}</div>
              <div className="stat-label">Open tabs</div>
            </div>
            <div className="stat">
              <div className="stat-value">
                {state.files.filter((file) => file.kind === "file").length.toString().padStart(2, "0")}
              </div>
              <div className="stat-label">Files in project</div>
            </div>
          </div>
        </div>

        {state.projects.length === 0 ? (
          <EmptyState
            icon={<SparkIcon size={34} />}
            title="Your workspace is empty"
            actions={
              <Button variant="primary" onClick={() => setShowNew(true)}>
                Create your first project
              </Button>
            }
          >
            Forge projects are plain HTML, CSS and JavaScript files — or declarative JSON screens for
            the native-style renderer. Start from a template, then edit and preview on device.
          </EmptyState>
        ) : (
          <>
            <div className="section-title">
              <h2>Recent projects</h2>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => store.navigate("projects")}
              >
                View all
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {recent.map((project) => (
                <button
                  key={project.id}
                  type="button"
                  className="recent-project"
                  onClick={() => requestOpen(project)}
                >
                  <span className="proj-icon">
                    {project.type === "web" ? (
                      <CodeIcon size={17} />
                    ) : project.type === "native" ? (
                      <LayersIcon size={17} />
                    ) : (
                      <CubeIcon size={17} />
                    )}
                  </span>
                  <span className="row-main">
                    <span className="row-title">{project.name}</span>
                    <span className="row-sub">
                      <span className={`pill ${project.type}`}>
                        {project.type === "web" ? "Web" : project.type === "native" ? "Native" : "C/C++"}
                      </span>
                      <span className="dot" />
                      Modified {relativeTime(project.updatedAt)}
                    </span>
                  </span>
                  <span className="faint" aria-hidden>
                    →
                  </span>
                </button>
              ))}
            </div>

            <div className="section-title">
              <h2>Quick actions</h2>
            </div>
            <div className="hero-actions">
              <Button size="sm" onClick={() => store.navigate("editor")}>
                Continue editing
              </Button>
              <Button size="sm" onClick={() => store.navigate("preview")}>
                Open preview
              </Button>
              <Button size="sm" onClick={() => store.navigate("settings")}>
                Settings
              </Button>
            </div>
          </>
        )}

        <div style={{ height: 24 }} />
      </div>

      {showNew ? <NewProjectDialog onClose={() => setShowNew(false)} /> : null}
      {dialog}
    </div>
  );
}
