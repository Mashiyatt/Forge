import { useEffect, useMemo, useState } from "react";
import { useForgeState, useStore } from "../store";
import { assembleWebPreview, type WebPreviewResult } from "../lib/preview/assemble";
import { ArrowLeftIcon, DeviceIcon, RefreshIcon, RotateIcon } from "./Icons";
import { Button, IconButton } from "./ui";

const DEVICES = [
  { id: "fit", label: "Fit width", width: 0, height: 0 },
  { id: "phone", label: "Phone · 390 × 844", width: 390, height: 844 },
  { id: "small", label: "Small phone · 360 × 640", width: 360, height: 640 },
  { id: "tablet", label: "Tablet · 768 × 1024", width: 768, height: 1024 },
] as const;

type DeviceId = (typeof DEVICES)[number]["id"];

interface PreviewMessage {
  source?: string;
  type?: string;
  message?: string;
}

export function WebPreview({ onBackToEditor }: { onBackToEditor?: () => void }) {
  const store = useStore();
  const state = useForgeState();
  const [result, setResult] = useState<WebPreviewResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [runtimeErrors, setRuntimeErrors] = useState<string[]>([]);
  const [device, setDevice] = useState<DeviceId>("fit");
  const [landscape, setLandscape] = useState(false);
  const [snapshotError, setSnapshotError] = useState<string | null>(null);
  const [slowLoad, setSlowLoad] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setRuntimeErrors([]);
    setSnapshotError(null);
    store
      .snapshotProject()
      .then(({ files, entry }) => {
        if (cancelled) return;
        if (!entry) {
          setResult({
            ok: false,
            entry: "",
            html: "",
            errors: ["No HTML entry file found in this project."],
            warnings: [],
            usedAssets: [],
          });
          setLoading(false);
          return;
        }
        setResult(assembleWebPreview({ files, entry }));
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setSnapshotError(error instanceof Error ? error.message : String(error));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [store, state.activeProjectId, state.previewNonce, state.activeTabPath, state.files.length]);

  useEffect(() => {
    if (!loading) {
      setSlowLoad(false);
      return;
    }
    const timer = setTimeout(() => setSlowLoad(true), 8000);
    return () => clearTimeout(timer);
  }, [loading, state.previewNonce]);

  useEffect(() => {
    const handler = (event: MessageEvent<PreviewMessage>) => {
      const data = event.data;
      if (!data || data.source !== "forge-preview") return;
      if (data.type === "ready") {
        setLoading(false);
      }
      if ((data.type === "error" || data.type === "console-error") && data.message) {
        setRuntimeErrors((previous) =>
          previous.includes(data.message!) ? previous : [...previous, data.message!].slice(0, 4),
        );
      }
    };
    window.addEventListener("message", handler);
    return () => window.removeEventListener("message", handler);
  }, []);

  const selected = DEVICES.find((candidate) => candidate.id === device) ?? DEVICES[0];
  const frameStyle = useMemo(() => {
    if (selected.id === "fit") return undefined;
    const width = landscape ? selected.height : selected.width;
    const height = landscape ? selected.width : selected.height;
    return {
      width: `min(${width}px, 100%)`,
      aspectRatio: `${width} / ${height}`,
      height: "auto",
    } as const;
  }, [landscape, selected]);

  const notices = result ? [...result.errors, ...runtimeErrors] : [];
  const warnings = result?.warnings ?? [];

  return (
    <div className="preview-pane">
      <div className="preview-toolbar">
        {onBackToEditor ? (
          <IconButton label="Back to editor" onClick={onBackToEditor}>
            <ArrowLeftIcon size={18} />
          </IconButton>
        ) : null}
        <span className="toolbar-label">Web</span>
        <select
          className="select"
          value={device}
          aria-label="Preview viewport"
          onChange={(event) => setDevice(event.target.value as DeviceId)}
        >
          {DEVICES.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
        <IconButton
          label={landscape ? "Switch to portrait" : "Switch to landscape"}
          onClick={() => setLandscape((value) => !value)}
          disabled={device === "fit"}
        >
          <RotateIcon size={18} />
        </IconButton>
        <IconButton
          label="Refresh preview"
          onClick={() => store.refreshPreview()}
          className={state.previewPending ? "active" : ""}
        >
          <RefreshIcon size={18} />
        </IconButton>
        <IconButton
          label={state.settings.autoRefresh ? "Auto-refresh is on" : "Auto-refresh is off"}
          active={state.settings.autoRefresh}
          onClick={() => store.updateSettings({ autoRefresh: !state.settings.autoRefresh })}
        >
          <DeviceIcon size={18} />
        </IconButton>
        <span className="toolbar-spacer" />
        <span className="faint mono" style={{ fontSize: 10.5 }}>
          {result?.entry ?? "—"}
        </span>
      </div>

      {snapshotError ? (
        <div className="preview-notice error">
          <span>Could not read project files: {snapshotError}</span>
        </div>
      ) : null}

      {notices.length > 0 ? (
        <div className="preview-notice error">
          <div>
            {notices.slice(0, 3).map((notice, index) => (
              <div key={`${notice}-${index}`} style={{ marginBottom: index < 2 ? 4 : 0 }}>
                {notice}
              </div>
            ))}
            {notices.length > 3 ? <div>+{notices.length - 3} more errors</div> : null}
          </div>
        </div>
      ) : null}

      {warnings.length > 0 && notices.length === 0 ? (
        <details className="errors-panel">
          <summary>{warnings.length} preview warning{warnings.length === 1 ? "" : "s"}</summary>
          <ul className="error-list" style={{ color: "var(--warn)" }}>
            {warnings.slice(0, 8).map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </details>
      ) : null}

      <div className="preview-stage">
        <div
          className={`device-frame ${selected.id === "fit" ? "full" : ""}`}
          style={frameStyle}
        >
          {result && result.ok ? (
            <iframe
              key={`${state.previewNonce}-${result.entry}`}
              title="Web preview"
              srcDoc={result.html}
              sandbox="allow-scripts allow-forms allow-modals allow-popups"
              onLoad={() => setLoading(false)}
            />
          ) : (
            <div
              style={{
                display: "grid",
                placeItems: "center",
                gap: 12,
                padding: 28,
                textAlign: "center",
                color: "#55606f",
                background: "var(--surface)",
                minHeight: 220,
                height: "100%",
              }}
            >
              <div>
                <p style={{ margin: "0 0 10px", fontSize: 13 }}>
                  {result ? result.errors[0] ?? "Nothing to preview yet." : "Loading project…"}
                </p>
                {result && !result.ok ? (
                  <Button
                    size="sm"
                    onClick={() =>
                      void store.createEntry(
                        "index.html",
                        "file",
                        '<!doctype html>\n<html>\n  <head>\n    <meta charset="utf-8" />\n    <title>Forge</title>\n  </head>\n  <body>\n    <h1>Hello Forge</h1>\n  </body>\n</html>\n',
                      )
                    }
                  >
                    Create index.html
                  </Button>
                ) : null}
              </div>
            </div>
          )}
          {loading && result?.ok ? (
            <div className="preview-overlay">
              {slowLoad ? "Preview is taking longer than expected…" : "Rendering preview…"}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
