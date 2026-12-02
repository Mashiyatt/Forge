import { EditorSelection } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { redo, undo } from "@codemirror/commands";
import { openSearchPanel } from "@codemirror/search";

let view: EditorView | null = null;

export function attachEditorView(next: EditorView): void {
  view = next;
}

export function detachEditorView(current: EditorView): void {
  if (view === current) view = null;
}

export function editorAvailable(): boolean {
  return view !== null;
}

function dispatchInsert(text: string): void {
  if (!view) return;
  const { from, to } = view.state.selection.main;
  view.dispatch({
    changes: { from, to, insert: text },
    selection: { anchor: from + text.length },
    scrollIntoView: true,
  });
  view.focus();
}

export function insertText(text: string): void {
  dispatchInsert(text);
}

export function insertPair(open: string, close: string): void {
  if (!view) return;
  const { from, to } = view.state.selection.main;
  const selected = view.state.sliceDoc(from, to);
  const insert = `${open}${selected}${close}`;
  view.dispatch({
    changes: { from, to, insert },
    selection: selected
      ? { anchor: from + open.length, head: from + open.length + selected.length }
      : { anchor: from + open.length },
    scrollIntoView: true,
  });
  view.focus();
}

export function indentSelection(): void {
  if (!view) return;
  const indent = " ".repeat(view.state.tabSize);
  const changes = view.state.changeByRange((range) => {
    const line = view!.state.doc.lineAt(range.from);
    return {
      changes: { from: line.from, insert: indent },
      range: EditorSelection.range(
        range.anchor + indent.length,
        range.head + indent.length,
      ),
    };
  });
  view.dispatch({ ...changes, scrollIntoView: true });
  view.focus();
}

export function dedentSelection(): void {
  if (!view) return;
  const changes = view.state.changeByRange((range) => {
    const line = view!.state.doc.lineAt(range.from);
    const match = line.text.match(/^ {1,4}/);
    if (!match) return { changes: [], range };
    const remove = match[0].length;
    return {
      changes: { from: line.from, to: line.from + remove },
      range: EditorSelection.range(
        Math.max(line.from, range.anchor - remove),
        Math.max(line.from, range.head - remove),
      ),
    };
  });
  view.dispatch({ ...changes, scrollIntoView: true });
  view.focus();
}

export function undoEdit(): void {
  if (!view) return;
  undo(view);
  view.focus();
}

export function redoEdit(): void {
  if (!view) return;
  redo(view);
  view.focus();
}

export function openFind(): void {
  if (!view) return;
  view.focus();
  openSearchPanel(view);
}

export function focusEditor(): void {
  view?.focus();
}

export function blurEditor(): void {
  view?.contentDOM.blur();
}
