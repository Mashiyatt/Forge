import { useState } from "react";
import { useForgeState, useStore } from "../store";
import { relativeTime } from "../lib/format";
import type { ProjectSummary } from "../lib/types";
import {
  CodeIcon,
  DownloadIcon,
  FolderIcon,
  LayersIcon,
  CubeIcon,
  MoreIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from "./Icons";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  IconButton,
  Menu,
  PromptDialog,
  type MenuItem,
} from "./ui";
import { NewProjectDialog } from "./NewProjectDialog";
import { useProjectOpener } from "./hooks";

export function ProjectsScreen() {
  const store = useStore();
  const state = useForgeState();
  const [showNew, setShowNew] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number; project: ProjectSummary } | null>(null);
  const [renameTarget, setRenameTarget] = useState<ProjectSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const { requestOpen, dialog: openDialog } = useProjectOpener();

  const items = (project: ProjectSummary): MenuItem[] => [
    { label: "Open", icon: <FolderIcon size={15} />, onSelect: () => requestOpen(project) },
    { label: "Rename", icon: <PencilIcon size={15} />, onSelect: () => setRenameTarget(project) },
    {
      label: "Export website",
      icon: <DownloadIcon size={15} />,
      onSelect: () => void store.exportProject(project),
    },
    {
      label: "Delete",
      icon: <TrashIcon size={15} />,
      danger: true,
      separatorBefore: true,
      onSelect: () => {
        if (state.settings.confirmDelete) setDeleteTarget(project);
        else void store.deleteProject(project.id);
      },
    },
  ];

  return (
    <div className="screen">
      <div className="screen-header">
        <h1>Projects</h1>
        <span className="pill">{state.projects.length}</span>
        <span className="spacer" />
        <Button variant="primary" size="sm" icon={<PlusIcon size={15} />} onClick={() => setShowNew(true)}>
          New
        </Button>
      </div>

      <div className="screen-scroll">
        {state.projects.length === 0 ? (
          <EmptyState
            icon={<FolderIcon size={34} />}
            title="No projects yet"
            actions={
              <Button variant="primary" onClick={() => setShowNew(true)}>
                New project
              </Button>
            }
          >
            Everything you create lives in this device's app storage. You can rename, export or
            delete projects at any time.
          </EmptyState>
        ) : (
          <div className="list">
            {[...state.projects]
              .sort((a, b) => b.updatedAt - a.updatedAt)
              .map((project) => {
                const isActive = project.id === state.activeProjectId;
                return (
                  <div className="list-row" key={project.id}>
                    <button
                      type="button"
                      onClick={() => requestOpen(project)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        flex: 1,
                        minWidth: 0,
                        background: "none",
                        color: "inherit",
                        textAlign: "left",
                      }}
                    >
                      <span className="proj-icon" style={{ color: project.type === "web" ? "var(--accent)" : "var(--warn)" }}>
                        {project.type === "web" ? (
                          <CodeIcon size={17} />
                        ) : project.type === "native" ? (
                          <LayersIcon size={17} />
                        ) : (
                          <CubeIcon size={17} />
                        )}
                      </span>
                      <span className="row-main">
                        <span className="row-title">
                          {project.name}
                          {isActive ? <span className="faint"> · open</span> : null}
                        </span>
                        <span className="row-sub">
                          <span className={`pill ${project.type}`}>
                            {project.type === "web" ? "Web" : project.type === "native" ? "Native" : "C/C++"}
                          </span>
                          <span>Modified {relativeTime(project.updatedAt)}</span>
                        </span>
                      </span>
                    </button>
                    <IconButton
                      label={`Actions for ${project.name}`}
                      onClick={(event) => {
                        const rect = event.currentTarget.getBoundingClientRect();
                        setMenu({
                          x: Math.min(rect.left, window.innerWidth - 200),
                          y: rect.bottom + 4,
                          project,
                        });
                      }}
                    >
                      <MoreIcon size={18} />
                    </IconButton>
                  </div>
                );
              })}
          </div>
        )}
        <div style={{ height: 24 }} />
      </div>

      {menu ? (
        <Menu
          x={menu.x}
          y={menu.y}
          items={items(menu.project)}
          onClose={() => setMenu(null)}
        />
      ) : null}

      {showNew ? <NewProjectDialog onClose={() => setShowNew(false)} /> : null}
      {openDialog}

      {renameTarget ? (
        <PromptDialog
          title="Rename project"
          label="Project name"
          initialValue={renameTarget.name}
          confirmLabel="Rename"
          validate={(value) =>
            !value ? "A name is required." : value.length > 60 ? "Keep it under 60 characters." : null
          }
          onSubmit={(value) => {
            const target = renameTarget;
            setRenameTarget(null);
            void store.renameProject(target.id, value);
          }}
          onCancel={() => setRenameTarget(null)}
        />
      ) : null}

      {deleteTarget ? (
        <ConfirmDialog
          title="Delete project?"
          message={`"${deleteTarget.name}" and all of its files will be permanently deleted from this device.${
            deleteTarget.id === state.activeProjectId && store.hasDirtyTabs()
              ? " Open tabs with unsaved changes will be discarded."
              : ""
          }`}
          confirmLabel="Delete project"
          danger
          onConfirm={() => {
            const target = deleteTarget;
            setDeleteTarget(null);
            void store.deleteProject(target.id);
          }}
          onCancel={() => setDeleteTarget(null)}
        />
      ) : null}
    </div>
  );
}
