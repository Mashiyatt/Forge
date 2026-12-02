import { useState, type CSSProperties, type ReactNode } from "react";
import { resolveProjectRef } from "../lib/paths";
import type { ForgeNode, NodeStyle } from "../lib/native/schema";

interface RenderContext {
  files: Map<string, string>;
  entry: string;
  onAction: (message: string) => void;
}

const FONT_WEIGHTS: Record<string, number> = {
  normal: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
};

const DEFAULT_TEXT = "#e6ebf3";
const DEFAULT_SURFACE = "#1b212b";
const DEFAULT_BORDER = "#303947";

function alignValue(value: NodeStyle["align"]): CSSProperties["alignItems"] {
  switch (value) {
    case "start":
      return "flex-start";
    case "center":
      return "center";
    case "end":
      return "flex-end";
    case "stretch":
      return "stretch";
    default:
      return undefined;
  }
}

function justifyValue(value: NodeStyle["justify"]): CSSProperties["justifyContent"] {
  switch (value) {
    case "start":
      return "flex-start";
    case "center":
      return "center";
    case "end":
      return "flex-end";
    case "space-between":
      return "space-between";
    case "space-around":
      return "space-around";
    default:
      return undefined;
  }
}

function dimension(value: number | string | undefined): CSSProperties["width"] {
  if (value === undefined) return undefined;
  return typeof value === "number" ? `${value}px` : value;
}

function assetUrl(context: RenderContext, src: string): string | null {
  if (/^(?:https?|data):/i.test(src)) return src;
  const resolved = resolveProjectRef(context.entry, src);
  if (!resolved) return null;
  const content = context.files.get(resolved);
  if (content === undefined) return null;
  return `data:image/svg+xml;base64,${btoa(
    new TextEncoder()
      .encode(content)
      .reduce((acc, byte) => acc + String.fromCharCode(byte), ""),
  )}`;
}

function NativeImage({ node, context }: { node: ForgeNode; context: RenderContext }) {
  const url = node.src ? assetUrl(context, node.src) : null;
  const [failed, setFailed] = useState(false);
  const width = node.style?.width ?? 64;
  const height = node.style?.height ?? 64;
  const radius = node.style?.borderRadius;

  if (!url || failed) {
    return (
      <div
        className="native-placeholder"
        style={{
          width: dimension(width),
          height: dimension(height),
          borderRadius: radius !== undefined ? `${radius}px` : 8,
          backgroundColor: "#171d26",
          flexShrink: 0,
        }}
        title={node.alt ?? node.src ?? "Missing image"}
      >
        {node.alt || "Image unavailable"}
      </div>
    );
  }

  return (
    <img
      src={url}
      alt={node.alt ?? ""}
      onError={() => setFailed(true)}
      style={{
        width: dimension(width),
        height: dimension(height),
        borderRadius: radius !== undefined ? `${radius}px` : undefined,
        objectFit: "cover",
        flexShrink: 0,
        backgroundColor: node.style?.backgroundColor,
      }}
    />
  );
}

function NativeTextField({ node }: { node: ForgeNode }) {
  const [value, setValue] = useState("");
  return (
    <label className="native-field">
      {node.label ? <span>{node.label}</span> : null}
      <input
        value={value}
        placeholder={node.placeholder ?? ""}
        onChange={(event) => setValue(event.target.value)}
        style={{
          borderRadius: node.style?.borderRadius !== undefined ? `${node.style.borderRadius}px` : 9,
        }}
      />
    </label>
  );
}

function renderNode(node: ForgeNode, key: string, context: RenderContext): ReactNode {
  const style = node.style ?? {};
  const shared: CSSProperties = {
    width: dimension(style.width),
    height: dimension(style.height),
    padding: style.padding !== undefined ? `${style.padding}px` : undefined,
    backgroundColor: style.backgroundColor,
    color: style.color,
    borderRadius: style.borderRadius !== undefined ? `${style.borderRadius}px` : undefined,
    border:
      style.borderWidth !== undefined || style.borderColor
        ? `${style.borderWidth ?? 1}px solid ${style.borderColor ?? DEFAULT_BORDER}`
        : undefined,
    boxSizing: "border-box",
    flexShrink: 0,
  };

  const children = node.children?.map((child, index) =>
    renderNode(child, `${key}.${index}`, context),
  );

  switch (node.type) {
    case "Column":
      return (
        <div
          key={key}
          style={{
            ...shared,
            display: "flex",
            flexDirection: "column",
            gap: style.gap ?? 12,
            alignItems: alignValue(style.align),
            justifyContent: justifyValue(style.justify),
            height: style.height !== undefined ? dimension(style.height) : undefined,
          }}
        >
          {children}
        </div>
      );
    case "Row":
      return (
        <div
          key={key}
          style={{
            ...shared,
            display: "flex",
            flexDirection: "row",
            gap: style.gap ?? 8,
            alignItems: alignValue(style.align) ?? "center",
            justifyContent: justifyValue(style.justify),
            flexWrap: "wrap",
          }}
        >
          {children}
        </div>
      );
    case "Container":
      return (
        <div
          key={key}
          style={{
            ...shared,
            display: "flex",
            flexDirection: "column",
            gap: style.gap ?? 8,
            alignItems: alignValue(style.align) ?? "stretch",
            justifyContent: justifyValue(style.justify),
          }}
        >
          {children}
        </div>
      );
    case "ScrollView":
      return (
        <div
          key={key}
          style={{
            ...shared,
            display: "flex",
            flexDirection: "column",
            gap: style.gap ?? 8,
            overflowY: "auto",
            maxHeight: "100%",
            flex: 1,
          }}
        >
          {children}
        </div>
      );
    case "Text":
      return (
        <span
          key={key}
          className="native-node-text"
          style={{
            ...shared,
            display: "block",
            fontSize: style.fontSize ?? 15,
            lineHeight: 1.5,
            fontWeight: FONT_WEIGHTS[style.fontWeight ?? "normal"] ?? 400,
            color: style.color ?? DEFAULT_TEXT,
            flexShrink: 1,
          }}
        >
          {node.text}
        </span>
      );
    case "Button":
      return (
        <button
          key={key}
          type="button"
          className="native-control"
          onClick={() => context.onAction(`Button "${node.text}" pressed`)}
          style={{
            ...shared,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            padding:
              style.padding !== undefined ? `${style.padding}px` : "11px 16px",
            backgroundColor: style.backgroundColor ?? DEFAULT_SURFACE,
            color: style.color ?? DEFAULT_TEXT,
            border: style.borderWidth !== undefined || style.borderColor
              ? `${style.borderWidth ?? 1}px solid ${style.borderColor ?? DEFAULT_BORDER}`
              : `1px solid ${DEFAULT_BORDER}`,
            borderRadius: style.borderRadius !== undefined ? `${style.borderRadius}px` : 9,
            fontSize: style.fontSize ?? 14,
            fontWeight: FONT_WEIGHTS[style.fontWeight ?? "medium"] ?? 500,
            alignSelf: "flex-start",
            width: dimension(style.width),
          }}
        >
          {node.text}
        </button>
      );
    case "TextField":
      return <NativeTextField key={key} node={node} />;
    case "Image":
      return <NativeImage key={key} node={node} context={context} />;
    case "Spacer":
      return (
        <div
          key={key}
          aria-hidden
          style={{
            height: style.height !== undefined ? dimension(style.height) : 8,
            flexGrow: style.height !== undefined ? 0 : 1,
            flexShrink: 0,
            minHeight: 8,
          }}
        />
      );
    default:
      return null;
  }
}

export function NativeRenderer({
  root,
  files,
  entry,
  onAction,
}: {
  root: ForgeNode;
  files: Map<string, string>;
  entry: string;
  onAction: (message: string) => void;
}) {
  const context: RenderContext = { files, entry, onAction };

  return <div className="native-root">{renderNode(root, "root", context)}</div>;
}
