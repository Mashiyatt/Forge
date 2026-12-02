import { useState } from "react";
import { TEMPLATES } from "../lib/templates";
import type { TemplateId } from "../lib/types";
import { useForgeState, useStore } from "../store";
import { Dialog, Button } from "./ui";
import { CodeIcon, CubeIcon, LayersIcon, SparkIcon } from "./Icons";

const ICONS: Record<TemplateId, React.ReactNode> = {
  "web-blank": <CodeIcon size={18} />,
  "web-landing": <SparkIcon size={18} />,
  "native-hello": <LayersIcon size={18} />,
  "code-c": <CubeIcon size={18} />,
};

export function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const store = useStore();
  const state = useForgeState();
  const [name, setName] = useState("");
  const [template, setTemplate] = useState<TemplateId>("web-blank");
  const [error, setError] = useState<string | null>(null);

  const submit = () => {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Give the project a name.");
      return;
    }
    if (trimmed.length > 60) {
      setError("Project names are limited to 60 characters.");
      return;
    }
    void store.createProject({ name: trimmed, template });
    onClose();
  };

  return (
    <Dialog
      title="New project"
      description="Projects are stored as plain files, so they stay portable."
      onClose={onClose}
      wide
      actions={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={submit} disabled={state.busy !== null}>
            Create project
          </Button>
        </>
      }
    >
      <form
        className="field"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <label className="field-label" htmlFor="project-name">
          Project name
        </label>
        <input
          id="project-name"
          className={`input ${error ? "invalid" : ""}`}
          value={name}
          autoFocus
          placeholder="my-forge-app"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(event) => {
            setName(event.target.value);
            setError(null);
          }}
        />
        {error ? <span className="hint error">{error}</span> : null}
      </form>

      <div className="field">
        <span className="field-label">Template</span>
        <div className="template-grid" role="radiogroup" aria-label="Project template">
          {TEMPLATES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={template === item.id}
              className="template-option"
              onClick={() => setTemplate(item.id)}
            >
              <span style={{ color: "var(--accent)", paddingTop: 1 }}>{ICONS[item.id]}</span>
              <span>
                <strong>{item.name}</strong>
                <span>{item.description}</span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
