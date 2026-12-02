import { useForgeState, useStore } from "../store";
import { CloseIcon } from "./Icons";
import { IconButton } from "./ui";

export function EditorTabs() {
  const store = useStore();
  const state = useForgeState();
  const tabs = state.tabs;
  const active = state.activeTabPath;

  if (tabs.length === 0) return null;

  return (
    <div className="editor-tabs" role="tablist" aria-label="Open files">
      {tabs.map((tab) => {
        const dirty = state.dirtyPaths.has(tab.path);
        return (
          <button
            key={tab.path}
            type="button"
            role="tab"
            aria-selected={active === tab.path}
            className={`editor-tab ${active === tab.path ? "active" : ""}`}
            onClick={() => store.setActiveTab(tab.path)}
          >
            <span className="tab-name">{tab.path.split("/").pop()}</span>
            {dirty ? <span className="tab-dot" aria-label="unsaved changes" /> : null}
            <IconButton
              label={`Close ${tab.path}`}
              small
              onClick={(event) => {
                event.stopPropagation();
                store.closeTab(tab.path);
              }}
            >
              <CloseIcon size={12} />
            </IconButton>
          </button>
        );
      })}
      <button
        type="button"
        className="editor-tab editor-tab-new"
        onClick={() => store.refreshFiles()}
        title="Refresh file list"
      >
        ↻
      </button>
    </div>
  );
}
