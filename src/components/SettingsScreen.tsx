import { useForgeState, useStore } from "../store";
import { useMediaQuery } from "./hooks";
import { SettingsIcon, TrashIcon } from "./Icons";
import { Button, EmptyState, Segmented, Stepper, Switch } from "./ui";

export function SettingsScreen() {
  const store = useStore();
  const state = useForgeState();
  const settings = state.settings;
  const wide = useMediaQuery("(min-width: 720px)");

  return (
    <div className="screen">
      <div className="screen-header">
        <h1>Settings</h1>
      </div>
      <div className="screen-scroll" style={{ maxWidth: 640, margin: "0 auto" }}>
        <section className="settings-group">
          <h2>Appearance</h2>
          <div className="settings-row">
            <div>
              <div className="settings-label">Theme</div>
              <div className="settings-hint">Color scheme applied to the editor and chrome.</div>
            </div>
            <Segmented
              label="Theme"
              value={settings.theme}
              options={[
                { value: "dark", label: "Dark" },
                { value: "light", label: "Light" },
              ]}
              onChange={(theme) => store.updateSettings({ theme })}
            />
          </div>
          <div className="settings-row">
            <div>
              <div className="settings-label">Editor font size</div>
              <div className="settings-hint">Monospace size in pixels.</div>
            </div>
            <Stepper
              label="Editor font size"
              value={settings.fontSize}
              min={10}
              max={22}
              onChange={(fontSize) => store.updateSettings({ fontSize })}
            />
          </div>
          <div className="settings-row">
            <div>
              <div className="settings-label">Tab size</div>
              <div className="settings-hint">Spaces per indentation level.</div>
            </div>
            <Stepper
              label="Tab size"
              value={settings.tabSize}
              min={2}
              max={8}
              step={2}
              onChange={(tabSize) => store.updateSettings({ tabSize })}
            />
          </div>
          <div className="settings-row">
            <div>
              <div className="settings-label">Accessory bar</div>
              <div className="settings-hint">Show the symbol bar above the Android keyboard.</div>
            </div>
            <Switch
              label="Toggle accessory bar"
              checked={settings.accessoryBar}
              onChange={(accessoryBar) => store.updateSettings({ accessoryBar })}
            />
          </div>
        </section>

        <section className="settings-group">
          <h2>Preview</h2>
          <div className="settings-row">
            <div>
              <div className="settings-label">Default preview</div>
              <div className="settings-hint">Which engine opens first in the Preview section.</div>
            </div>
            <Segmented
              label="Default preview"
              value={settings.defaultPreview}
              options={[
                { value: "web", label: "Web" },
                { value: "native", label: "Native-style" },
              ]}
              onChange={(defaultPreview) => store.updateSettings({ defaultPreview })}
            />
          </div>
          <div className="settings-row">
            <div>
              <div className="settings-label">Auto-refresh</div>
              <div className="settings-hint">Re-render the preview when files change.</div>
            </div>
            <Switch
              label="Toggle auto-refresh"
              checked={settings.autoRefresh}
              onChange={(autoRefresh) => store.updateSettings({ autoRefresh })}
            />
          </div>
          <div className="settings-row">
            <div>
              <div className="settings-label">Confirm before delete</div>
              <div className="settings-hint">Ask before removing a project.</div>
            </div>
            <Switch
              label="Toggle confirm before delete"
              checked={settings.confirmDelete}
              onChange={(confirmDelete) => store.updateSettings({ confirmDelete })}
            />
          </div>
        </section>

        <section className="settings-group">
          <h2>Storage</h2>
          <div className="settings-row">
            <div>
              <div className="settings-label">Backend</div>
              <div className="settings-hint">
                {state.backend === "tauri" ? "Tauri device storage (Rust + SQLite)" : "Browser storage (IndexedDB)"}
              </div>
            </div>
            <span className="pill">{state.backend}</span>
          </div>
          <div className="settings-row">
            <div>
              <div className="settings-label">Projects on device</div>
              <div className="settings-hint">{state.projects.length} project(s) stored locally.</div>
            </div>
            <Button
              size="sm"
              variant="danger"
              icon={<TrashIcon size={14} />}
              onClick={() => store.clearAllProjects()}
              disabled={state.projects.length === 0}
            >
              Clear all
            </Button>
          </div>
        </section>

        <section className="settings-group">
          <h2>About</h2>
          <div className="settings-row">
            <div>
              <div className="settings-label">Forge</div>
              <div className="settings-hint">Version 0.1.0 · Tauri 2 + Rust + React</div>
            </div>
            <SettingsIcon size={20} />
          </div>
        </section>
        <div style={{ height: 24 }} />
      </div>
    </div>
  );
}
