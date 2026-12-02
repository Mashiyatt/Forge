import { extensionOf, resolveProjectRef } from "../paths";

export interface WebPreviewInput {
  files: Map<string, string>;
  entry: string;
  makeUrl?: (path: string, content: string) => string;
}

export interface WebPreviewResult {
  ok: boolean;
  entry: string;
  html: string;
  errors: string[];
  warnings: string[];
  usedAssets: string[];
}

const MIME_TYPES: Record<string, string> = {
  html: "text/html",
  htm: "text/html",
  css: "text/css",
  js: "text/javascript",
  mjs: "text/javascript",
  json: "application/json",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  ico: "image/x-icon",
  woff: "font/woff",
  woff2: "font/woff2",
  ttf: "font/ttf",
  otf: "font/otf",
  mp3: "audio/mpeg",
  mp4: "video/mp4",
  webm: "video/webm",
};

function mimeFor(path: string): string {
  return MIME_TYPES[extensionOf(path)] ?? "application/octet-stream";
}

function escapeScript(content: string): string {
  return content.replace(/<\/script/gi, "<\\/script");
}

function escapeStyle(content: string): string {
  return content.replace(/<\/style/gi, "<\\/style");
}

const DEFAULT_DOCUMENT = `<!doctype html>
<html><head><meta name="viewport" content="width=device-width, initial-scale=1" /></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#0f1216;color:#98a2b3;font-family:system-ui,sans-serif;padding:24px;text-align:center">
<div><p style="font-size:14px">This project has no <code>index.html</code> entry point.</p>
<p style="font-size:13px;opacity:.7">Create an HTML file and choose it as the preview entry.</p></div>
</body></html>`;

export function assembleWebPreview(input: WebPreviewInput): WebPreviewResult {
  const { files, entry } = input;
  const makeUrl = input.makeUrl ?? ((path: string, content: string) => toDataUrl(path, content));

  const errors: string[] = [];
  const warnings: string[] = [];
  const usedAssets: string[] = [];
  const urlCache = new Map<string, string>();

  const assetUrl = (path: string): string => {
    const cached = urlCache.get(path);
    if (cached) return cached;
    const content = files.get(path);
    if (content === undefined) return "";
    const url = makeUrl(path, content);
    urlCache.set(path, url);
    usedAssets.push(path);
    return url;
  };

  const source = files.get(entry.trim());
  if (source === undefined) {
    return {
      ok: false,
      entry,
      html: DEFAULT_DOCUMENT,
      errors: [`Entry file "${entry}" was not found in this project.`],
      warnings,
      usedAssets,
    };
  }

  const missing = new Set<string>();
  const resolveRef = (fromPath: string, ref: string): string | null => {
    const resolved = resolveProjectRef(fromPath, ref);
    if (!resolved) return null;
    if (!files.has(resolved)) {
      missing.add(resolved);
      return null;
    }
    return resolved;
  };

  let html = source;

  html = html.replace(
    /<link\b[^>]*>/gi,
    (tag) => {
      if (!/rel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
      const hrefMatch = tag.match(/href\s*=\s*["']([^"']+)["']/i);
      if (!hrefMatch) return tag;
      const target = resolveRef(entry, hrefMatch[1]);
      if (!target) return tag;
      const css = files.get(target) ?? "";
      const rewritten = rewriteCssUrls(css, target, files, assetUrl, missing);
      return `<style data-forge-src="${escapeAttribute(target)}">\n${escapeStyle(rewritten)}\n</style>`;
    },
  );

  html = html.replace(
    /<script\b([^>]*)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi,
    (tag, pre: string, src: string, post: string) => {
      const target = resolveRef(entry, src);
      if (!target) return tag;
      const attrs = `${pre} ${post}`;
      if (/type\s*=\s*["']?module/i.test(attrs)) {
        warnings.push(
          `Module script "${src}" stays as a reference; relative imports will not resolve in preview.`,
        );
        return tag;
      }
      const code = files.get(target) ?? "";
      return `<script data-forge-src="${escapeAttribute(target)}">\n${escapeScript(code)}\n</script>`;
    },
  );

  html = html.replace(
    /\b(src|poster)\s*=\s*["']([^"']+)["']/gi,
    (match, attr: string, value: string) => {
      const target = resolveRef(entry, value);
      if (!target) return match;
      return `${attr}="${escapeAttribute(assetUrl(target))}"`;
    },
  );

  html = html.replace(
    /url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi,
    (match, _quote: string, value: string) => {
      if (/^(?:data|blob|https?):/i.test(value.trim())) return match;
      const target = resolveRef(entry, value);
      if (!target) return match;
      return `url("${assetUrl(target)}")`;
    },
  );

  for (const path of missing) {
    warnings.push(`Missing asset: ${path}`);
  }

  const baseHref = entry.includes("/") ? entry.slice(0, entry.lastIndexOf("/") + 1) : "";
  const reporter = `<script>
(function(){
  var send=function(payload){ try { parent.postMessage(Object.assign({source:"forge-preview"},payload),"*"); } catch(e){} };
  window.addEventListener("error", function(event){
    send({type:"error", message: (event && event.message) || "Script error", line: event && event.lineno});
  });
  window.addEventListener("unhandledrejection", function(event){
    var reason = event && event.reason;
    send({type:"error", message: "Unhandled promise rejection: " + (reason && reason.message ? reason.message : String(reason))});
  });
  var _error = console.error;
  console.error = function(){
    try { send({type:"console-error", message: Array.prototype.map.call(arguments, function(a){ return typeof a === "string" ? a : (a && a.message) || String(a); }).join(" ")}); } catch(e){}
    _error.apply(console, arguments);
  };
  window.addEventListener("DOMContentLoaded", function(){ send({type:"ready"}); });
})();
</script>`;

  const headClose = html.search(/<\/head>/i);
  if (headClose >= 0) {
    html = `${html.slice(0, headClose)}${reporter}\n${html.slice(headClose)}`;
  } else {
    html = `<!doctype html><html><head>${reporter}${baseHref ? `<base href="./">` : ""}</head><body>${html}</body></html>`;
  }

  return { ok: true, entry, html, errors, warnings, usedAssets };
}

function rewriteCssUrls(
  css: string,
  fromPath: string,
  files: Map<string, string>,
  assetUrl: (path: string) => string,
  missing: Set<string>,
): string {
  return css.replace(/url\(\s*(['"]?)([^)'"]+)\1\s*\)/gi, (match, _quote: string, value: string) => {
    if (/^(?:data|blob|https?):/i.test(value.trim())) return match;
    const target = resolveProjectRef(fromPath, value);
    if (!target) return match;
    if (!files.has(target)) {
      missing.add(target);
      return match;
    }
    return `url("${assetUrl(target)}")`;
  });
}

function escapeAttribute(value: string): string {
  return value.replace(/"/g, "&quot;");
}

function toDataUrl(path: string, content: string): string {
  const bytes = new TextEncoder().encode(content);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mimeFor(path)};base64,${btoa(binary)}`;
}
