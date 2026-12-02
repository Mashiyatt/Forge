import {
  dedentSelection,
  indentSelection,
  insertPair,
  insertText,
  openFind,
  redoEdit,
  undoEdit,
} from "./editorBridge";

interface KeySpec {
  label: string;
  title: string;
  run: () => void;
  wide?: boolean;
}

const PAIRS: [string, string][] = [
  ["{", "}"],
  ["(", ")"],
  ["[", "]"],
  ["<", ">"],
  ['"', '"'],
  ["'", "'"],
];

const SINGLES = ["/", ";", ":", "=", ".", "#", "&", "|", "*", "_", "$", "!"];

export function AccessoryBar() {
  const keys: KeySpec[] = [
    ...PAIRS.map(([open, close]) => ({
      label: `${open}${close}`,
      title: `Insert ${open}${close}`,
      run: () => insertPair(open, close),
    })),
    ...SINGLES.map((char) => ({
      label: char,
      title: `Insert ${char}`,
      run: () => insertText(char),
    })),
    { label: "⇥ Indent", title: "Indent line", run: indentSelection, wide: true },
    { label: "⇤", title: "Outdent line", run: dedentSelection },
    { label: "Undo", title: "Undo", run: undoEdit, wide: true },
    { label: "Redo", title: "Redo", run: redoEdit, wide: true },
    { label: "Find", title: "Find and replace", run: openFind, wide: true },
  ];

  return (
    <div className="accessory" role="toolbar" aria-label="Code insertion shortcuts">
      {keys.map((key) => (
        <button
          key={key.label + key.title}
          type="button"
          className={`key ${key.wide ? "wide" : ""}`}
          title={key.title}
          aria-label={key.title}
          onPointerDown={(event) => {
            event.preventDefault();
            key.run();
          }}
        >
          {key.label}
        </button>
      ))}
    </div>
  );
}
