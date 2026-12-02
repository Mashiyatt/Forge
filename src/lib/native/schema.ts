export const COMPONENT_TYPES = [
  "Container",
  "Column",
  "Row",
  "Text",
  "Button",
  "TextField",
  "Image",
  "Spacer",
  "ScrollView",
] as const;

export type ComponentType = (typeof COMPONENT_TYPES)[number];

const CONTAINER_TYPES = new Set<ComponentType>([
  "Container",
  "Column",
  "Row",
  "ScrollView",
]);

export type AlignValue = "start" | "center" | "end" | "stretch";
export type JustifyValue = "start" | "center" | "end" | "space-between" | "space-around";
export type FontWeightValue = "normal" | "medium" | "semibold" | "bold";

export interface NodeStyle {
  padding?: number;
  gap?: number;
  width?: number | string;
  height?: number | string;
  backgroundColor?: string;
  color?: string;
  fontSize?: number;
  fontWeight?: FontWeightValue;
  borderRadius?: number;
  borderColor?: string;
  borderWidth?: number;
  align?: AlignValue;
  justify?: JustifyValue;
}

export interface ForgeNode {
  type: ComponentType;
  text?: string;
  src?: string;
  alt?: string;
  placeholder?: string;
  label?: string;
  children?: ForgeNode[];
  style?: NodeStyle;
}

export interface ValidationIssue {
  path: string;
  message: string;
}

export type ParseResult =
  | { ok: true; root: ForgeNode; warnings: ValidationIssue[] }
  | { ok: false; root: null; errors: ValidationIssue[]; warnings: ValidationIssue[] };

const MAX_DEPTH = 24;
const MAX_NODES = 800;

const STYLE_KEYS = new Set([
  "padding",
  "gap",
  "width",
  "height",
  "backgroundColor",
  "color",
  "fontSize",
  "fontWeight",
  "borderRadius",
  "borderColor",
  "borderWidth",
  "align",
  "justify",
]);

const ALIGN_VALUES = new Set(["start", "center", "end", "stretch"]);
const JUSTIFY_VALUES = new Set(["start", "center", "end", "space-between", "space-around"]);
const WEIGHT_VALUES = new Set(["normal", "medium", "semibold", "bold"]);

function isColor(value: unknown): boolean {
  if (typeof value !== "string" || !value.trim()) return false;
  return /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value.trim()) ||
    /^(?:rgb|rgba|hsl|hsla)\([^)]*\)$/i.test(value.trim()) ||
    /^[a-z]+$/i.test(value.trim());
}

function isDimension(value: unknown): boolean {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0;
  if (typeof value === "string") {
    return /^\d+(?:\.\d+)?(?:px|%|rem|em|vh|vw)$/.test(value.trim()) || /^auto$/.test(value.trim());
  }
  return false;
}

function isNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function parseForgeUI(source: string): ParseResult {
  const warnings: ValidationIssue[] = [];
  if (source.trim() === "") {
    return {
      ok: false,
      root: null,
      errors: [{ path: "document", message: "The file is empty. Add a JSON UI description." }],
      warnings,
    };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(source);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      root: null,
      errors: [{ path: "document", message: `Invalid JSON — ${message}` }],
      warnings,
    };
  }

  const errors: ValidationIssue[] = [];
  let count = 0;

  const visit = (value: unknown, path: string, depth: number): ForgeNode | null => {
    if (depth > MAX_DEPTH) {
      errors.push({ path, message: `Nested deeper than ${MAX_DEPTH} levels.` });
      return null;
    }
    count += 1;
    if (count > MAX_NODES) {
      if (count === MAX_NODES + 1) {
        errors.push({ path, message: `Document has more than ${MAX_NODES} components.` });
      }
      return null;
    }
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      errors.push({ path, message: "Each component must be a JSON object." });
      return null;
    }

    const record = value as Record<string, unknown>;
    const type = record.type;
    if (typeof type !== "string") {
      errors.push({ path, message: 'Missing "type". Expected one of: ' + COMPONENT_TYPES.join(", ") + "." });
      return null;
    }
    if (!COMPONENT_TYPES.includes(type as ComponentType)) {
      errors.push({
        path: `${path}.type`,
        message: `Unknown component "${type}". Supported: ${COMPONENT_TYPES.join(", ")}.`,
      });
      return null;
    }

    const nodeType = type as ComponentType;
    const node: ForgeNode = { type: nodeType };
    let valid = true;

    const requireString = (key: "text" | "src", optional = false) => {
      const raw = record[key];
      if (raw === undefined || raw === null) {
        if (!optional) {
          errors.push({ path: `${path}.${key}`, message: `<${nodeType}> needs a "${key}" string.` });
          valid = false;
        }
        return;
      }
      if (typeof raw !== "string") {
        errors.push({ path: `${path}.${key}`, message: `"${key}" must be a string.` });
        valid = false;
        return;
      }
      node[key] = raw;
    };

    if (nodeType === "Text" || nodeType === "Button") requireString("text");
    if (nodeType === "Image") requireString("src");

    for (const key of ["alt", "placeholder", "label"] as const) {
      const raw = record[key];
      if (raw === undefined) continue;
      if (typeof raw !== "string") {
        errors.push({ path: `${path}.${key}`, message: `"${key}" must be a string.` });
        valid = false;
      } else {
        node[key] = raw;
      }
    }

    if (record.style !== undefined) {
      if (!record.style || typeof record.style !== "object" || Array.isArray(record.style)) {
        errors.push({ path: `${path}.style`, message: '"style" must be an object.' });
        valid = false;
      } else {
        const style = validateStyle(record.style as Record<string, unknown>, path, errors);
        if (style) node.style = style;
        else valid = false;
      }
    }

    const children = record.children;
    if (children !== undefined) {
      if (!CONTAINER_TYPES.has(nodeType)) {
        errors.push({
          path: `${path}.children`,
          message: `<${nodeType}> cannot have children. Use Container, Column, Row or ScrollView.`,
        });
        valid = false;
      } else if (!Array.isArray(children)) {
        errors.push({ path: `${path}.children`, message: '"children" must be an array.' });
        valid = false;
      } else {
        const parsedChildren: ForgeNode[] = [];
        children.forEach((child, index) => {
          const parsed = visit(child, `${path}.children[${index}]`, depth + 1);
          if (parsed) parsedChildren.push(parsed);
        });
        node.children = parsedChildren;
      }
    }

    return valid ? node : null;
  };

  const root = visit(raw, "root", 0);
  if (errors.length > 0 || !root) {
    for (const key of Object.keys(raw as Record<string, unknown>)) {
      if (!["type", "style", "children", "text", "src", "alt", "placeholder", "label"].includes(key)) {
        warnings.push({ path: `root.${key}`, message: `Unknown property "${key}" is ignored.` });
      }
    }
    return { ok: false, root: null, errors, warnings };
  }

  const collectWarnings = (node: ForgeNode, path: string) => {
    if (!CONTAINER_TYPES.has(node.type) && node.children && node.children.length > 0) {
      warnings.push({ path, message: `Children of <${node.type}> are ignored.` });
    }
    if (!node.text && !CONTAINER_TYPES.has(node.type) && node.type !== "Image" && node.type !== "TextField" && node.type !== "Spacer") {
      warnings.push({ path, message: `<${node.type}> has no text.` });
    }
    node.children?.forEach((child, index) => collectWarnings(child, `${path}.children[${index}]`));
  };
  collectWarnings(root, "root");

  return { ok: true, root, warnings };
}

function validateStyle(
  style: Record<string, unknown>,
  path: string,
  errors: ValidationIssue[],
): NodeStyle | null {
  const out: NodeStyle = {};
  let valid = true;
  const fail = (key: string, message: string) => {
    errors.push({ path: `${path}.style.${key}`, message });
    valid = false;
  };

  for (const key of Object.keys(style)) {
    if (!STYLE_KEYS.has(key)) {
      continue;
    }
  }

  for (const key of ["padding", "gap", "borderRadius", "borderWidth"] as const) {
    const value = style[key];
    if (value === undefined) continue;
    if (!isNonNegative(value)) {
      fail(key, `"${key}" must be a non-negative number.`);
      continue;
    }
    if (key === "borderRadius" && value > 400) fail(key, '"borderRadius" is too large.');
    else if (key === "padding" && value > 200) fail(key, '"padding" is too large.');
    else if (key === "gap" && value > 200) fail(key, '"gap" is too large.');
    else out[key] = value;
  }

  for (const key of ["width", "height"] as const) {
    const value = style[key];
    if (value === undefined) continue;
    if (!isDimension(value)) {
      fail(key, `"${key}" must be a number or a size such as "100%" or "auto".`);
      continue;
    }
    out[key] = value as number | string;
  }

  for (const key of ["backgroundColor", "color", "borderColor"] as const) {
    const value = style[key];
    if (value === undefined) continue;
    if (!isColor(value)) {
      fail(key, `"${key}" must be a colour such as "#1b1f26" or "tomato".`);
      continue;
    }
    out[key] = value as string;
  }

  if (style.fontSize !== undefined) {
    const value = style.fontSize;
    if (typeof value !== "number" || !Number.isFinite(value) || value < 6 || value > 200) {
      fail("fontSize", '"fontSize" must be a number between 6 and 200.');
    } else {
      out.fontSize = value;
    }
  }

  if (style.fontWeight !== undefined) {
    const value = style.fontWeight;
    if (typeof value !== "string" || !WEIGHT_VALUES.has(value)) {
      fail("fontWeight", '"fontWeight" must be one of: normal, medium, semibold, bold.');
    } else {
      out.fontWeight = value as FontWeightValue;
    }
  }

  if (style.align !== undefined) {
    if (typeof style.align !== "string" || !ALIGN_VALUES.has(style.align)) {
      fail("align", '"align" must be one of: start, center, end, stretch.');
    } else {
      out.align = style.align as AlignValue;
    }
  }

  if (style.justify !== undefined) {
    if (typeof style.justify !== "string" || !JUSTIFY_VALUES.has(style.justify)) {
      fail("justify", '"justify" must be one of: start, center, end, space-between, space-around.');
    } else {
      out.justify = style.justify as JustifyValue;
    }
  }

  return valid ? out : null;
}
