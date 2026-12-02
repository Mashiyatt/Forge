import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useForgeState, useStore } from "../store";
import type { FileEntry } from "../lib/types";
import { FileIcon, FolderIcon, MoreIcon, PlusIcon, TrashIcon } from "./Icons";
import { IconButton } from "./ui";

interface NodeState {
  path: string;
  name: string;
  depth: number;
  kind: "file" | "dir";
  collapsed: boolean;
}

export function Explorer() {
  const store = useStore();
  const state = useForgeState();
  const [menu, setMenu] = useState<{ x: number; y: number; path: string; kind: "file" | "dir" } | null>(null);
  const [creating, setCreating] = useState<{ kind: "file" | "dir"; parent: string } | null>(null);
  const [newName, setNewName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const files = state.files;
  const collapsed = state.collapsedDirs;

  const rootNodes: NodeState[] = [];
  const nodeMap = new Map<string, NodeState>();
  for (const entry of files) {
    const segments = entry.path.split("/");
    for (let index = 0; index < segments.length; index += 1) {
      const path = segments.slice(0, index + 1).join("/");
      if (nodeMap.has(path)) continue;
      nodeMap.set(path, {
        path,
        name: segments[index],
        depth: index,
        kind: index === segments.length - 1 ? entry.kind : "dir",
        collapsed: collapsed.has(path),
      });
    }
  }

  const sorted = [...nodeMap.values()].sort((a, b) => {
    if (a.depth !== b.depth) return a.depth - b.depth;
    const aParent = a.path.split("/").slice(0, -1).join("/");
    const bParent = b.path.split("/").slice(0, -1).join("/");
    if (aParent !== bParent) return aParent.localeCompare(bParent);
    if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const visible: NodeState[] = [];
  const hiddenParents = new Set<string>();
  for (const node of sorted) {
    const parent = node.path.split("/").slice(0, -1).join("/");
    if (parent && hiddenParents.has(parent)) {
      hiddenParents.add(node.path);
      continue;
    }
    visible.push(node);
    if (node.kind === "dir" && node.collapsed) hiddenParents.add(node.path);
  }

  const openFile = (entry: FileEntry) => {
    if (entry.kind === "dir") {
      store.toggleDir(entry.path);
      return;
    }
    store.openFile(entry.path);
  };

  const handleCreate = async () => {
    if (!creating || !newName.trim()) {
      setCreating(null);
      setNewName("");
      return;
    }
    try {
      await store.createEntry(creating.parent, newName.trim(), creating.kind);
    } catch (error) {
      store.toast(error instanceof Error ? error.message : String(error), "error");
    } finally {
      setCreating(null);
      setNewName("");
    }
  };

  const handleRename = (path: string) => {
    store.promptRename(path);
    setMenu(null);
  };

  const handleDelete = (path: string) => {
    store.requestDelete(path);
    setMenu(null);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.preventDefault();
      void handleCreate();
    } else if (event.key === "Escape") {
      setCreating(null);
      setNewName("");
    }
  };

  useEffect(() => {
    if (creating) inputRef.current?.focus();
  }, [creating]);

  return (
    <div className="explorer">
      <div className="explorer-head">
        <span className="explorer-title">Files</span>
        <div className="explorer-actions">
          <IconButton
            label="New file"
            small
            onClick={() => setCreating({ kind: "file", parent: "" })}
          >
            <PlusIcon size={14} />
          </IconButton>
          <IconButton
            label="New folder"
            small
            onClick={() => setCreating({ kind: "dir", parent: "" })}
          >
            <FolderIcon size={14} />
          </IconButton>
        </div>
      </div>
      <div className="explorer-list">
        {visible.map((node) => {
          const isActive = node.kind === "file" && state.activeTabPath === node.path;
          const isDirty = node.kind === "file" && state.dirtyPaths.has(node.path);
          return (
            <div
              key={node.path}
              className={`tree-row ${isActive ? "active" : ""}`}
              style={{ paddingLeft: 8 + node.depth * 14 }}
              onClick={() => {
                const entry = files.find((file) => file.path === node.path);
                if (entry) openFile(entry);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu({ x: event.clientX, y: event.clientY, path: node.path, kind: node.kind });
              }}
            >
              <span className="tree-chevron">
                {node.kind === "dir" ? (
                  node.collapsed ? <ChevronRightIcon size={12} /> : <ChevronDownIcon size={12} />
                ) : null}
              </span>
              <span className="tree-icon">
                {node.kind === "dir" ? <FolderIcon size={14} /> : <FileIcon size={14} />}
              </span>
              <span className="tree-name">{node.name}</span>
              {isDirty ? <span className="tree-dot" aria-label="unsaved changes" /> : null}
              <button
                type="button"
                className="tree-more"
                aria-label={`Actions for ${node.name}`}
                onClick={(event) => {
                  event.stopPropagation();
                  setMenu({ x: event.clientX, y: event.clientY, path: node.path, kind: node.kind });
                }}
              >
                <MoreIcon size={13} />
              </button>
            </div>
          );
        })}
        {creating ? (
          <div className="tree-row" style={{ paddingLeft: 8 + (creating.parent ? creating.parent.split("/").length : 0) * 14 }}>
            <span className="tree-chevron" />
            <span className="tree-icon">
              {creating.kind === "dir" ? <FolderIcon size={14} /> : <FileIcon size={14} />}
            </span>
            <input
              ref={inputRef}
              className="tree-input"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              onKeyDown={handleKeyDown}
              onBlur={() => void handleCreate()}
              placeholder={creating.kind === "dir" ? "folder name" : "file name"}
            />
          </div>
        ) : null}
      </div>
      {menu ? (
        <div className="tree-menu">
          <button type="button" onClick={() => handleRename(menu.path)}>
            Rename
          </button>
          <button type="button" onClick={() => handleDelete(menu.path)}>
            Delete
          </button>
          {menu.kind === "dir" ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setCreating({ kind: "file", parent: menu.path });
                  setMenu(null);
                }}
              >
                New file inside
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreating({ kind: "dir", parent: menu.path });
                  setMenu(null);
                }}
              >
                New folder inside
              </button>
            </>
          ) : null}
          <button type="button" onClick={() => setMenu(null)}>
            Cancel
          </button>
        </div>
      ) : null}
    </div>
  );
}

const ChevronRightIcon = ChevronRight;
const ChevronDownIcon = ChevronDown;

import { ChevronRight, ChevronDown } from "./Icons";
