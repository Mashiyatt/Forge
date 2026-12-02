import { useEffect, useState } from "react";
import { useForgeState, useStore } from "../store";
import { parseForgeUI, type ForgeNode, type ValidationIssue } from "../lib/native/schema";
import { ArrowLeftIcon, RefreshIcon } from "./Icons";
import { IconButton } from "./ui";
import { NativeRenderer } from "./NativeRenderer";

interface ParseState {
  ok: boolean;
  root: ForgeNode | null;
  entry: string;
  source: string;
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  files: Map<string, string>;
}

export function NativePreview({ onBackToEditor }: { onBackToEditor?: () => void }) {
  const store = useStore();
  const state = useForgeState();
  const [parsed, setParsed] = useState<ParseState | null>(null);
  const [entryMissing, setEntryMissing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    store
      .snapshotProject()
      .then(({ files, entry }) => {
        if (cancelled) return;
        if (!entry) {
          setEntryMissing(true);
          setParsed(null);
          return;
        }
        setEntryMissing(false);
        const source = files.get(entry) ?? "";
        const result = parseForgeUI(source);
        setParsed({
          ok: result.ok,
          root: result.ok ? result.root : null,
          entry,
          source,
          errors: result.ok ? [] : result.errors,
          warnings: result.warnings,
          files,
        });
      })
      .catch(() => {
        if (!cancelled) setParsed(null);
      });
    return () => {
      cancelled = true;
    };
  }, [store, state.activeProjectId, state.previewNonce, state.activeTabPath, state.files.length]);

  return (
    <div className="preview-pane">
      <div className="preview-toolbar">
        {onBackToEditor ? (
          <IconButton label="Back to editor" onClick={onBackToEditor}>
            <ArrowLeftIcon size={18} />
          </IconButton>
        ) : null}
        <span className="toolbar-label">Native-style</span>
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
          <span className="mono" style={{ fontSize: 10 }}>
            auto
          </span>
        </IconButton>
        <span className="toolbar-spacer" />
        <span className="faint mono" style={{ fontSize: 10.5 }}>
          {parsed?.entry ?? "—"}
        </span>
      </div>

      {entryMissing ? (
        <div className="preview-notice">
          <span>
            This project has no <code>.forgeui</code> screen file. Add one, or open a native-style
            template project.
          </span>
        </div>
      ) : null}

      {parsed && parsed.errors.length > 0 ? (
        <details className="errors-panel" open>
          <summary>
            {parsed.errors.length} layout error{parsed.errors.length === 1 ? "" : "s"}
          </summary>
          <ul className="error-list">
            {parsed.errors.map((issue, index) => (
              <li key={`${issue.path}-${index}`}>
                <strong>{issue.path}</strong> — {issue.message}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {parsed && parsed.warnings.length > 0 ? (
        <details className="errors-panel">
          <summary>
            {parsed.warnings.length} warning{parsed.warnings.length === 1 ? "" : "s"}
          </summary>
          <ul className="error-list" style={{ color: "var(--warn)" }}>
            {parsed.warnings.map((issue, index) => (
              <li key={`${issue.path}-${index}`}>
                <strong>{issue.path}</strong> — {issue.message}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      <div className="native-canvas">
        <div className="native-device">
          {parsed?.ok && parsed.root ? (
            <NativeRenderer
              root={parsed.root}
              files={parsed.files}
              entry={parsed.entry}
              onAction={(message) => store.logNativeEvent(message)}
            />
          ) : (
            <div
              style={{
                padding: "40px 20px",
                textAlign: "center",
                color: "#7d8798",
                fontSize: 12.5,
                lineHeight: 1.6,
              }}
            >
              {entryMissing
                ? "No screen file to render."
                : parsed
                  ? "Fix the layout errors above to render this screen."
                  : "Loading screen…"}
            </div>
          )}
        </div>
      </div>

      <div className="native-log">
        <div className="log-head">
          <span>Interactions</span>
          {state.nativeLog.length > 0 ? (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ minHeight: 20, padding: "0 6px", fontSize: 10.5 }}
              onClick={() => store.clearNativeLog()}
            >
              Clear
            </button>
          ) : null}
        </div>
        {state.nativeLog.length === 0 ? (
          <div className="log-line">Tap a Button in the preview to test interactions.</div>
        ) : (
          state.nativeLog.map((line, index) => (
            <div className="log-line" key={`${line}-${index}`}>
              {line}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
