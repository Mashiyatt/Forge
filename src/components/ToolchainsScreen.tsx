import { useEffect, useState } from "react";
import { useForgeState, useStore } from "../store";
import {
  loadToolchains,
  type ToolchainsOverview,
  installToolchain,
  removeToolchain,
  buildProject,
  runProject,
  type BuildResult,
  type RunResult,
} from "../lib/toolchains/client";
import { planBuild, BUILD_FILE, planSummary } from "../lib/toolchains/manifest";
import { catalogForPlatform } from "../lib/toolchains/catalog";
import { CubeIcon, DownloadIcon, PlayIcon, RefreshIcon, ToolsIcon, TrashIcon } from "./Icons";
import { Button, EmptyState, Segmented } from "./ui";

export function ToolchainsScreen() {
  const store = useStore();
  const state = useForgeState();
  const project = state.projects.find((candidate) => candidate.id === state.activeProjectId);
  const [overview, setOverview] = useState<ToolchainsOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [installing, setInstalling] = useState<string | null>(null);
  const [buildResult, setBuildResult] = useState<BuildResult | null>(null);
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [buildManifest, setBuildManifest] = useState<string | null>(null);
  const [buildError, setBuildError] = useState<string | null>(null);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      setOverview(await loadToolchains());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (!project || project.type !== "code") return;
    void store
      .readFile(project.id, BUILD_FILE)
      .then((content) => setBuildManifest(content))
      .catch(() => setBuildManifest(null));
  }, [project, store, state.activeTabPath]);

  const plan = buildManifest ? planBuild(buildManifest) : null;

  const handleInstall = async (id: string) => {
    setInstalling(id);
    setError(null);
    try {
      await installToolchain(id);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setInstalling(null);
    }
  };

  const handleRemove = async (id: string) => {
    setError(null);
    try {
      await removeToolchain(id);
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const handleBuild = async () => {
    if (!project) return;
    setBuildError(null);
    setBuildResult(null);
    setRunResult(null);
    try {
      const result = await buildProject(project.id);
      setBuildResult(result);
      if (result.ok && result.artifact) {
        store.toast(`Built ${result.artifact}`, "success");
      } else if (!result.ok) {
        store.toast(result.message, "error");
      }
    } catch (cause) {
      setBuildError(cause instanceof Error ? cause.message : String(cause));
    }
  };

  const handleRun = async () => {
    if (!project) return;
    setRunResult(null);
    try {
      const result = await runProject(project.id);
      setRunResult(result);
      if (result.ok) store.toast("Program finished", "success");
      else store.toast(result.message, "error");
    } catch (cause) {
      setRunResult({
        ok: false,
        message: cause instanceof Error ? cause.message : String(cause),
        command: [],
        stdout: "",
        stderr: "",
        exitCode: null,
        timedOut: false,
      });
    }
  };

  const compatible = overview ? catalogForPlatform(overview.hostPlatform) : [];
  const installedIds = new Set(overview?.installed.map((tool) => tool.id) ?? []);

  return (
    <div className="screen">
      <div className="screen-header">
        <h1>Tools</h1>
        <span className="pill">{overview?.backend ?? "web"}</span>
        <span className="spacer" />
        <Button size="sm" variant="ghost" onClick={() => void refresh()} disabled={loading}>
          <RefreshIcon size={14} />
        </Button>
      </div>
      <div className="screen-scroll">
        {error ? <div className="notice error">{error}</div> : null}
        {!overview ? (
          <EmptyState icon={<ToolsIcon size={34} />} title="Loading toolchains…" />
        ) : (
          <>
            <section className="settings-group">
              <h2>Host</h2>
              <div className="settings-row">
                <div>
                  <div className="settings-label">Platform</div>
                  <div className="settings-hint">{overview.hostPlatform}</div>
                </div>
                <span className="pill">{overview.buildAvailable ? "builds enabled" : "no builds"}</span>
              </div>
              {overview.notes.map((note, index) => (
                <p key={index} className="faint" style={{ fontSize: 12, margin: "8px 0 0" }}>
                  {note}
                </p>
              ))}
            </section>

            <section className="settings-group">
              <h2>Installed toolchains</h2>
              {overview.installed.length === 0 ? (
                <p className="faint" style={{ fontSize: 12.5 }}>No toolchains installed yet.</p>
              ) : (
                <div className="list">
                  {overview.installed.map((tool) => (
                    <div className="list-row" key={tool.id}>
                      <span className="proj-icon">
                        <CubeIcon size={17} />
                      </span>
                      <span className="row-main">
                        <span className="row-title">{tool.label}</span>
                        <span className="row-sub">
                          {tool.version} · {tool.languages.join(", ")} · {tool.size} B
                        </span>
                      </span>
                      <Button
                        size="sm"
                        variant="danger"
                        icon={<TrashIcon size={14} />}
                        onClick={() => void handleRemove(tool.id)}
                      >
                        Remove
                      </Button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="settings-group">
              <h2>Catalog</h2>
              <p className="faint" style={{ fontSize: 12.5, margin: "0 0 10px" }}>
                Toolchains are downloaded only from pinned HTTPS URLs with a verified SHA-256.
                Android cannot execute downloaded ELF binaries, so this screen is limited to
                desktop builds.
              </p>
              <div className="list">
                {compatible.map((entry) => {
                  const installed = installedIds.has(entry.id);
                  const busy = installing === entry.id;
                  return (
                    <div className="list-row" key={entry.id}>
                      <span className="row-main">
                        <span className="row-title">{entry.label}</span>
                        <span className="row-sub">
                          {entry.version} · {entry.size} B · {entry.homepage}
                        </span>
                      </span>
                      <Button
                        size="sm"
                        variant={installed ? "ghost" : "primary"}
                        icon={<DownloadIcon size={14} />}
                        disabled={installed || busy || !overview.buildAvailable}
                        onClick={() => void handleInstall(entry.id)}
                      >
                        {installed ? "Installed" : busy ? "Installing…" : "Install"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </section>

            {project?.type === "code" ? (
              <section className="settings-group">
                <h2>Build and run</h2>
                <div className="settings-row">
                  <div>
                    <div className="settings-label">Project</div>
                    <div className="settings-hint">{project.name}</div>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <Button size="sm" variant="primary" onClick={() => void handleBuild()} disabled={!overview.buildAvailable}>
                      Build
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => void handleRun()} disabled={!buildResult?.ok}>
                      <PlayIcon size={14} />
                      Run
                    </Button>
                  </div>
                </div>
                {plan ? (
                  <div className="build-plan">
                    <div className="build-plan-head">{planSummary(plan)}</div>
                    {plan.steps.map((step, index) => (
                      <div key={index} className="build-step">
                        <div className="build-step-label">{step.label}</div>
                        <pre className="build-step-cmd">{step.command.join(" ")}</pre>
                      </div>
                    ))}
                    {plan.run ? (
                      <div className="build-step">
                        <div className="build-step-label">Run</div>
                        <pre className="build-step-cmd">{plan.run.command.join(" ")}</pre>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {buildError ? <div className="notice error">{buildError}</div> : null}
                {buildResult ? (
                  <pre className="build-output">{buildResult.steps.map((step) => `${step.label}\n${step.stdout}${step.stderr}`).join("\n")}</pre>
                ) : null}
                {runResult ? (
                  <pre className="build-output">{runResult.stdout}{runResult.stderr}</pre>
                ) : null}
              </section>
            ) : null}
          </>
        )}
        <div style={{ height: 24 }} />
      </div>
    </div>
  );
}
