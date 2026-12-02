import { useCallback, useEffect, useRef } from "react";
import { Compartment, EditorState, type Extension } from "@codemirror/state";
import {
  EditorView,
  crosshairCursor,
  drawSelection,
  dropCursor,
  highlightActiveLine,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
} from "@codemirror/view";
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
} from "@codemirror/commands";
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  HighlightStyle,
  indentOnInput,
  indentUnit,
  syntaxHighlighting,
} from "@codemirror/language";
import {
  autocompletion,
  closeBrackets,
  closeBracketsKeymap,
  completionKeymap,
} from "@codemirror/autocomplete";
import { highlightSelectionMatches, search, searchKeymap } from "@codemirror/search";
import { cpp } from "@codemirror/lang-cpp";
import { css } from "@codemirror/lang-css";
import { html } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { json } from "@codemirror/lang-json";
import { python } from "@codemirror/lang-python";
import { rust } from "@codemirror/lang-rust";
import { tags as t } from "@lezer/highlight";
import { useStore, useForgeState } from "../store";
import { languageForPath } from "../lib/paths";
import type { OpenTab, Settings } from "../lib/types";
import { attachEditorView, detachEditorView } from "./editorBridge";

const themeCompartment = new Compartment();
const fontCompartment = new Compartment();
const indentCompartment = new Compartment();

const themeSpec = (dark: boolean) =>
  EditorView.theme(
    {
      "&": {
        height: "100%",
        backgroundColor: "transparent",
        color: dark ? "#e6ebf3" : "#1a2029",
      },
      "&.cm-focused": { outline: "none" },
      ".cm-scroller": {
        fontFamily:
          'ui-monospace, "SFMono-Regular", "JetBrains Mono", "Roboto Mono", Menlo, monospace',
        lineHeight: "1.55",
      },
      ".cm-content": { padding: "8px 0 40vh", caretColor: dark ? "#7aa2ff" : "#2f6bdd" },
      ".cm-line": { padding: "0 10px" },
      ".cm-gutters": {
        backgroundColor: "transparent",
        borderRight: `1px solid ${dark ? "#222a36" : "#e3e8f0"}`,
        color: dark ? "#66717f" : "#8b95a5",
      },
      ".cm-activeLineGutter": {
        backgroundColor: dark ? "#181e27" : "#eef2f8",
        color: dark ? "#98a3b4" : "#4b5563",
      },
      ".cm-activeLine": { backgroundColor: dark ? "rgba(122,162,255,0.055)" : "rgba(47,107,221,0.05)" },
      ".cm-selectionBackground, &.cm-focused .cm-selectionBackground, ::selection": {
        backgroundColor: dark ? "rgba(122,162,255,0.24) !important" : "rgba(47,107,221,0.18) !important",
      },
      ".cm-cursor, .cm-dropCursor": {
        borderLeftColor: dark ? "#7aa2ff" : "#2f6bdd",
        borderLeftWidth: "2px",
      },
      ".cm-foldPlaceholder": {
        backgroundColor: dark ? "#232b38" : "#e6ebf3",
        border: "none",
        color: dark ? "#98a3b4" : "#55606f",
        padding: "0 4px",
        borderRadius: "3px",
      },
      ".cm-panels": {
        backgroundColor: dark ? "#181e27" : "#f4f6f9",
        color: dark ? "#e6ebf3" : "#1a2029",
        borderColor: dark ? "#222a36" : "#dfe4ec",
      },
      ".cm-searchMatch": {
        backgroundColor: dark ? "rgba(224,178,92,0.28)" : "rgba(224,178,92,0.4)",
        outline: "1px solid rgba(224,178,92,0.45)",
      },
      ".cm-searchMatch.cm-searchMatch-selected": {
        backgroundColor: dark ? "rgba(122,162,255,0.35)" : "rgba(47,107,221,0.28)",
      },
      ".cm-tooltip": {
        backgroundColor: dark ? "#1e2531" : "#ffffff",
        border: `1px solid ${dark ? "#2e3846" : "#c9d1dd"}`,
        borderRadius: "6px",
        boxShadow: "0 8px 28px rgba(0,0,0,0.35)",
      },
      ".cm-tooltip-autocomplete > ul > li[aria-selected]": {
        backgroundColor: dark ? "#18233a" : "#e6eefc",
        color: dark ? "#e6ebf3" : "#101720",
      },
      ".cm-matchingBracket, .cm-nonmatchingBracket": {
        backgroundColor: dark ? "rgba(122,162,255,0.2)" : "rgba(47,107,221,0.16)",
        outline: `1px solid ${dark ? "rgba(122,162,255,0.4)" : "rgba(47,107,221,0.35)"}`,
      },
    },
    { dark },
  );

const darkHighlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.definitionKeyword], color: "#b49cf8" },
  { tag: [t.string, t.special(t.string)], color: "#8ecfa8" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "#dda86e" },
  { tag: [t.lineComment, t.blockComment, t.docComment], color: "#5b6675", fontStyle: "italic" },
  { tag: [t.propertyName, t.attributeValue], color: "#8ec7e6" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "#7aa2ff" },
  { tag: [t.typeName, t.className, t.namespace], color: "#6fc7c0" },
  { tag: [t.tagName, t.angleBracket], color: "#e58cae" },
  { tag: [t.attributeName], color: "#c3a8f0" },
  { tag: [t.variableName, t.definition(t.variableName)], color: "#dfe6f0" },
  { tag: [t.operator, t.derefOperator], color: "#a7b4c6" },
  { tag: [t.punctuation, t.bracket, t.separator], color: "#8b97a8" },
  { tag: [t.meta, t.processingInstruction], color: "#8b97a8" },
  { tag: t.heading, color: "#7aa2ff", fontWeight: "600" },
  { tag: [t.link, t.url], color: "#6fc7c0" },
  { tag: t.invalid, color: "#ec6a75" },
]);

const lightHighlight = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.moduleKeyword, t.definitionKeyword], color: "#7a3fc4" },
  { tag: [t.string, t.special(t.string)], color: "#1f7a4d" },
  { tag: [t.number, t.bool, t.null, t.atom], color: "#96550f" },
  { tag: [t.lineComment, t.blockComment, t.docComment], color: "#8a94a3", fontStyle: "italic" },
  { tag: [t.propertyName, t.attributeValue], color: "#0d6b86" },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: "#1f4fbf" },
  { tag: [t.typeName, t.className, t.namespace], color: "#0f6b62" },
  { tag: [t.tagName, t.angleBracket], color: "#a12356" },
  { tag: [t.attributeName], color: "#6b3fa0" },
  { tag: [t.variableName, t.definition(t.variableName)], color: "#1f2937" },
  { tag: [t.operator, t.derefOperator], color: "#4b5563" },
  { tag: [t.punctuation, t.bracket, t.separator], color: "#5b6675" },
  { tag: [t.meta, t.processingInstruction], color: "#5b6675" },
  { tag: t.heading, color: "#1f4fbf", fontWeight: "600" },
  { tag: [t.link, t.url], color: "#0f6b62" },
  { tag: t.invalid, color: "#c2384a" },
]);

function buildTheme(settings: Settings): Extension {
  const dark = settings.theme === "dark";
  return [themeSpec(dark), syntaxHighlighting(dark ? darkHighlight : lightHighlight)];
}

function buildFont(size: number): Extension {
  return EditorView.theme({
    ".cm-scroller": { fontSize: `${size}px` },
    ".cm-content": { fontSize: `${size}px` },
    ".cm-gutters": { fontSize: `${Math.max(10, size - 2)}px` },
  });
}

function buildIndent(tabSize: number): Extension {
  return [EditorState.tabSize.of(tabSize), indentUnit.of(" ".repeat(tabSize))];
}

function languageFor(path: string): Extension {
  switch (languageForPath(path)) {
    case "html":
      return html({ autoCloseTags: true, matchClosingTags: true });
    case "css":
      return css();
    case "javascript":
      return javascript({ jsx: true, typescript: path.endsWith("ts") || path.endsWith("tsx") });
    case "json":
      return json();
    case "c":
      return cpp();
    case "python":
      return python();
    case "rust":
      return rust();
    default:
      return [];
  }
}

interface CachedState {
  state: EditorState;
  scrollTop: number;
  scrollLeft: number;
}

export function CodeEditor({
  projectId,
  onFocusChange,
}: {
  projectId: string;
  onFocusChange?: (focused: boolean) => void;
}) {
  const store = useStore();
  const state = useForgeState();
  const settings = state.settings;
  const path = state.activeTabPath;
  const tab = state.tabs.find((candidate) => candidate.path === path) ?? null;

  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const cacheRef = useRef(new Map<string, CachedState>());
  const pathRef = useRef<string | null>(null);
  const tabRef = useRef<OpenTab | null>(tab);
  const pendingRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selectionRef = useRef({ anchor: 0, head: 0 });
  const settingsRef = useRef(settings);
  const focusRef = useRef(onFocusChange);
  tabRef.current = tab;
  settingsRef.current = settings;
  focusRef.current = onFocusChange;

  const flush = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const currentPath = pathRef.current;
    if (!currentPath) return;
    if (pendingRef.current !== null) {
      store.updateBuffer(currentPath, pendingRef.current);
      pendingRef.current = null;
    }
    store.setTabCursor(currentPath, selectionRef.current);
  }, [store]);

  const buildState = useCallback(
    (target: OpenTab): EditorState => {
      const current = settingsRef.current;
      return EditorState.create({
        doc: target.content,
        extensions: [
          lineNumbers(),
          highlightActiveLineGutter(),
          highlightActiveLine(),
          foldGutter({ openText: "▾", closedText: "▸" }),
          drawSelection(),
          dropCursor(),
          rectangularSelection(),
          crosshairCursor(),
          history(),
          bracketMatching(),
          closeBrackets(),
          autocompletion({ activateOnTyping: true, maxRenderedOptions: 12 }),
          highlightSelectionMatches(),
          search({ top: true }),
          indentOnInput(),
          themeCompartment.of(buildTheme(current)),
          fontCompartment.of(buildFont(current.fontSize)),
          indentCompartment.of(buildIndent(current.tabSize)),
          languageFor(target.path),
          keymap.of([
            {
              key: "Mod-s",
              preventDefault: true,
              run: () => {
                void store.saveActive();
                return true;
              },
            },
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...searchKeymap,
            ...historyKeymap,
            ...foldKeymap,
            ...completionKeymap,
            indentWithTab,
          ]),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              pendingRef.current = update.state.doc.toString();
              if (timerRef.current) clearTimeout(timerRef.current);
              timerRef.current = setTimeout(() => {
                timerRef.current = null;
                flush();
              }, 220);
            }
            if (update.selectionSet) {
              selectionRef.current = update.state.selection.main;
            }
          }),
          EditorView.domEventHandlers({
            focus: () => focusRef.current?.(true),
            blur: () => focusRef.current?.(false),
          }),
          EditorView.contentAttributes.of({
            "aria-label": `Editing ${target.path}`,
            autocapitalize: "off",
            autocorrect: "off",
            spellcheck: "false",
          }),
        ],
      });
    },
    [flush, store],
  );

  const applySettings = useCallback(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = settingsRef.current;
    view.dispatch({
      effects: [
        themeCompartment.reconfigure(buildTheme(current)),
        fontCompartment.reconfigure(buildFont(current.fontSize)),
        indentCompartment.reconfigure(buildIndent(current.tabSize)),
      ],
    });
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    const initial = tabRef.current;
    if (!host || !initial) return;
    const view = new EditorView({
      state: buildState(initial),
      parent: host,
    });
    viewRef.current = view;
    attachEditorView(view);
    pathRef.current = initial.path;
    selectionRef.current = initial.cursor;
    const frame = requestAnimationFrame(() => {
      view.scrollDOM.scrollTop = initial.scrollTop;
      view.scrollDOM.scrollLeft = initial.scrollLeft;
    });
    return () => {
      cancelAnimationFrame(frame);
      flush();
      const currentPath = pathRef.current;
      if (currentPath) {
        cacheRef.current.set(currentPath, {
          state: view.state,
          scrollTop: view.scrollDOM.scrollTop,
          scrollLeft: view.scrollDOM.scrollLeft,
        });
      }
      detachEditorView(view);
      view.destroy();
      viewRef.current = null;
      cacheRef.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  useEffect(() => {
    const view = viewRef.current;
    const target = tabRef.current;
    if (!view || !target) return;
    if (pathRef.current === target.path) return;

    flush();
    const previousPath = pathRef.current;
    if (previousPath) {
      cacheRef.current.set(previousPath, {
        state: view.state,
        scrollTop: view.scrollDOM.scrollTop,
        scrollLeft: view.scrollDOM.scrollLeft,
      });
    }

    const cached = cacheRef.current.get(target.path);
    view.setState(cached ? cached.state : buildState(target));
    applySettings();
    pathRef.current = target.path;
    selectionRef.current = target.cursor;
    const top = cached?.scrollTop ?? target.scrollTop;
    const left = cached?.scrollLeft ?? target.scrollLeft;
    requestAnimationFrame(() => {
      view.scrollDOM.scrollTop = top;
      view.scrollDOM.scrollLeft = left;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  useEffect(() => {
    if (!path) return;
    return store.registerFlush(path, flush);
  }, [path, flush, store]);

  useEffect(() => {
    applySettings();
  }, [applySettings, settings.fontSize, settings.theme, settings.tabSize]);

  return <div className="cm-host" ref={hostRef} />;
}
