import { Component, useEffect, type ErrorInfo, type ReactNode } from "react";
import { useForgeState, type ForgeStore } from "./store";
import { HomeScreen } from "./components/HomeScreen";
import { ProjectsScreen } from "./components/ProjectsScreen";
import { EditorScreen } from "./components/EditorScreen";
import { PreviewScreen } from "./components/PreviewScreen";
import { SettingsScreen } from "./components/SettingsScreen";
import { ToolchainsScreen } from "./components/ToolchainsScreen";
import { useUnsavedGuard, useVisualViewport } from "./components/hooks";
import {
  CodeIcon,
  ForgeMark,
  FolderIcon,
  HomeIcon,
  PreviewIcon,
  SettingsIcon,
  ToolsIcon,
} from "./components/Icons";
import { Toasts } from "./components/ui";
import type { Screen } from "./lib/types";

const APP_VERSION = typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.1.0";

const NAV: { id: Screen; label: string; icon: ReactNode }[] = [
  { id: "home", label: "Home", icon: <HomeIcon size={19} /> },
  { id: "projects", label: "Projects", icon: <FolderIcon size={19} /> },
  { id: "editor", label: "Editor", icon: <CodeIcon size={19} /> },
  { id: "preview", label: "Preview", icon: <PreviewIcon size={19} /> },
  { id: "toolchains", label: "Tools", icon: <ToolsIcon size={19} /> },
  { id: "settings", label: "Settings", icon: <SettingsIcon size={19} /> },
];

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Forge UI error", error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="screen" style={{ padding: 24 }}>
          <h1 style={{ fontSize: 18, marginTop: 0 }}>Forge hit an unexpected error</h1>
          <p style={{ color: "var(--text-dim)", fontSize: 13, lineHeight: 1.6 }}>
            The interface stopped rendering. Saved project files are untouched on disk. Reloading
            rebuilds the interface from stored projects; unsaved editor buffers are lost.
          </p>
          <pre
            className="mono"
            style={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 8,
              padding: 12,
              fontSize: 11.5,
              overflow: "auto",
              color: "var(--danger)",
            }}
          >
            {this.state.error.message}
          </pre>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
            Reload Forge
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function Splash({ error, onRetry }: { error: string | null; onRetry: () => void }) {
  return (
    <div
      style={{
        height: "100%",
        display: "grid",
        placeItems: "center",
        padding: 24,
        background: "var(--bg)",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
        <ForgeMark size={44} />
        <div style={{ textAlign: "center" }}>
          <div style={{ fontWeight: 600, letterSpacing: "0.02em" }}>Forge</div>
          <div className="faint" style={{ fontSize: 12, marginTop: 3 }}>
            {error ? "Could not open project storage" : "Loading workspace…"}
          </div>
        </div>
        {error ? (
          <>
            <div className="global-error" style={{ maxWidth: 420, margin: 0 }}>
              {error}
            </div>
            <button type="button" className="btn" onClick={onRetry}>
              Try again
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

function Shell({ store }: { store: ForgeStore }) {
  const state = useForgeState();
  useUnsavedGuard();
  useVisualViewport();

  useEffect(() => {
    void store.boot();
    // Boot once per application instance.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!state.booted) {
    return (
      <Splash
        error={state.bootError}
        onRetry={() => {
          void store.boot();
        }}
      />
    );
  }

  return (
    <div className="app">
      <div className="app-body">
        <nav className="rail" aria-label="Primary navigation">
          <div className="rail-brand">
            <ForgeMark size={26} />
            <span className="rail-brand-name">Forge</span>
          </div>
          <div className="rail-nav">
            {NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                className="rail-item"
                aria-current={state.screen === item.id ? "page" : undefined}
                onClick={() => store.navigate(item.id)}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>
          <div className="rail-footer">
            <div className="mono">v{APP_VERSION}</div>
            <div style={{ marginTop: 4 }}>
              {store.getState().storageLabel.startsWith("Device") ? "On-device storage" : "Browser storage"}
            </div>
          </div>
        </nav>

        <main className="screen" id="main">
          {state.screen === "home" ? <HomeScreen /> : null}
          {state.screen === "projects" ? <ProjectsScreen /> : null}
          {state.screen === "editor" ? <EditorScreen /> : null}
          {state.screen === "preview" ? <PreviewScreen /> : null}
          {state.screen === "toolchains" ? <ToolchainsScreen /> : null}
          {state.screen === "settings" ? <SettingsScreen /> : null}
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Primary navigation">
        {NAV.map((item) => (
          <button
            key={item.id}
            type="button"
            className="nav-item"
            aria-current={state.screen === item.id ? "page" : undefined}
            onClick={() => store.navigate(item.id)}
          >
            {item.icon}
            {item.label}
          </button>
        ))}
      </nav>

      {state.busy ? (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            top: "calc(10px + env(safe-area-inset-top))",
            left: "50%",
            transform: "translateX(-50%)",
            background: "var(--surface-3)",
            border: "1px solid var(--border-strong)",
            borderRadius: 999,
            padding: "5px 13px",
            fontSize: 11.5,
            color: "var(--text-dim)",
            zIndex: 70,
            boxShadow: "var(--shadow)",
          }}
        >
          {state.busy}…
        </div>
      ) : null}

      <Toasts />
    </div>
  );
}

export function App({ store }: { store: ForgeStore }) {
  return (
    <ErrorBoundary>
      <Shell store={store} />
    </ErrorBoundary>
  );
}
