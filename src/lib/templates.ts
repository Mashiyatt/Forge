import type { ProjectType, TemplateId } from "./types";

export interface TemplateFile {
  path: string;
  content: string;
}

export interface ProjectTemplate {
  id: TemplateId;
  name: string;
  type: ProjectType;
  description: string;
  entry: string;
  files: TemplateFile[];
}

const blankWeb: ProjectTemplate = {
  id: "web-blank",
  name: "Blank web app",
  type: "web",
  description: "index.html, styles.css and script.js wired together.",
  entry: "index.html",
  files: [
    {
      path: "index.html",
      content: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Hello Forge</title>
    <link rel="stylesheet" href="styles.css" />
  </head>
  <body>
    <main class="card">
      <h1>Built on Forge</h1>
      <p>Edit these files, then switch to Preview.</p>
      <button id="greet" type="button">Say hello</button>
      <p id="output" class="output"></p>
    </main>
    <script src="script.js"></script>
  </body>
</html>
`,
    },
    {
      path: "styles.css",
      content: `:root {
  color-scheme: dark;
  --bg: #14171c;
  --surface: #1b1f26;
  --text: #e6e9ef;
  --muted: #98a2b3;
  --accent: #6aa8ff;
}

* {
  box-sizing: border-box;
}

body {
  margin: 0;
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: var(--bg);
  color: var(--text);
  font-family: system-ui, -apple-system, "Roboto", sans-serif;
  padding: 24px;
}

.card {
  width: min(420px, 100%);
  background: var(--surface);
  border: 1px solid #2a303a;
  border-radius: 12px;
  padding: 24px;
}

h1 {
  font-size: 22px;
  margin: 0 0 8px;
}

p {
  color: var(--muted);
  line-height: 1.5;
}

button {
  margin-top: 8px;
  padding: 10px 16px;
  border-radius: 8px;
  border: 1px solid #3a4556;
  background: #222836;
  color: var(--text);
  font-size: 14px;
}

button:active {
  background: var(--accent);
  color: #0b0e13;
}

.output {
  color: var(--accent);
  min-height: 1.2em;
}
`,
    },
    {
      path: "script.js",
      content: `const button = document.getElementById("greet");
const output = document.getElementById("output");
let taps = 0;

button?.addEventListener("click", () => {
  taps += 1;
  if (output) output.textContent = \`Hello from Forge — tap \${taps}\`;
});
`,
    },
  ],
};

const landingWeb: ProjectTemplate = {
  id: "web-landing",
  name: "Landing page",
  type: "web",
  description: "A single-section marketing page with an inline SVG asset.",
  entry: "index.html",
  files: [
    {
      path: "index.html",
      content: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Northwind</title>
    <link rel="stylesheet" href="styles.css" />
  </head>
  <body>
    <header class="bar">
      <img src="assets/mark.svg" alt="" width="28" height="28" />
      <span class="brand">Northwind</span>
    </header>
    <main>
      <h1>Ship on device.</h1>
      <p>Forge projects are plain files, so your work stays portable.</p>
      <a class="cta" href="#details">Read more</a>
      <section id="details">
        <h2>Details</h2>
        <p>Everything here is rendered by the Android WebView preview.</p>
      </section>
    </main>
    <script src="script.js"></script>
  </body>
</html>
`,
    },
    {
      path: "styles.css",
      content: `:root {
  color-scheme: dark;
  --ink: #e8ecf3;
  --muted: #97a1b2;
  --line: #262c36;
  --accent: #7fbcff;
}

body {
  margin: 0;
  background: #101318;
  color: var(--ink);
  font-family: system-ui, "Roboto", sans-serif;
  line-height: 1.6;
}

.bar {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 16px 20px;
  border-bottom: 1px solid var(--line);
}

.brand {
  font-weight: 600;
  letter-spacing: 0.02em;
}

main {
  padding: 32px 20px 64px;
  max-width: 640px;
  margin: 0 auto;
}

h1 {
  font-size: 32px;
  line-height: 1.15;
  margin: 0 0 12px;
}

h2 {
  font-size: 18px;
  margin-top: 40px;
}

p {
  color: var(--muted);
  margin: 0 0 20px;
}

.cta {
  display: inline-block;
  color: var(--accent);
  text-decoration: none;
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 10px 16px;
}

.cta:active {
  background: #1b2230;
}

#details {
  scroll-margin-top: 24px;
}
`,
    },
    {
      path: "script.js",
      content: `document.querySelector(".cta")?.addEventListener("click", () => {
  document.documentElement.dataset.visited = "true";
});
`,
    },
    {
      path: "assets/mark.svg",
      content: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">
  <rect width="32" height="32" rx="8" fill="#1d2430"/>
  <path d="M9 22V10h13" stroke="#7fbcff" stroke-width="2.5" stroke-linecap="round"/>
  <path d="M14 22V15h8" stroke="#7fbcff" stroke-width="2.5" stroke-linecap="round" opacity="0.65"/>
</svg>
`,
    },
  ],
};

const nativeHello: ProjectTemplate = {
  id: "native-hello",
  name: "Native-style UI",
  type: "native",
  description: "Declarative JSON screen rendered by Forge's own renderer.",
  entry: "screen.forgeui",
  files: [
    {
      path: "screen.forgeui",
      content: JSON.stringify(
        {
          type: "ScrollView",
          style: { padding: 20, backgroundColor: "#12151b" },
          children: [
            {
              type: "Column",
              style: { gap: 14 },
              children: [
                {
                  type: "Text",
                  text: "Welcome to Forge",
                  style: { fontSize: 26, fontWeight: "bold", color: "#f2f5fa" },
                },
                {
                  type: "Text",
                  text: "Rendered by the native-style preview engine.",
                  style: { fontSize: 14, color: "#8e99aa" },
                },
                {
                  type: "Image",
                  src: "assets/mark.svg",
                  alt: "Forge mark",
                  style: { width: 56, height: 56, borderRadius: 14, backgroundColor: "#1b2230" },
                },
                {
                  type: "TextField",
                  label: "Project name",
                  placeholder: "forge-app",
                },
                {
                  type: "Row",
                  style: { gap: 10 },
                  children: [
                    { type: "Button", text: "Get started", style: { backgroundColor: "#2d6cf6" } },
                    { type: "Button", text: "Docs" },
                  ],
                },
                { type: "Spacer", style: { height: 8 } },
                {
                  type: "Container",
                  style: {
                    padding: 14,
                    backgroundColor: "#171b23",
                    borderRadius: 12,
                    borderColor: "#242b36",
                    borderWidth: 1,
                  },
                  children: [
                    {
                      type: "Text",
                      text: "Container · padding 14 · radius 12",
                      style: { fontSize: 13, color: "#9aa5b6" },
                    },
                  ],
                },
              ],
            },
          ],
        },
        null,
        2,
      ),
    },
    {
      path: "assets/mark.svg",
      content: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">
  <rect width="32" height="32" rx="8" fill="#1d2430"/>
  <path d="M9 22V10h13" stroke="#7fbcff" stroke-width="2.5" stroke-linecap="round"/>
  <path d="M14 22V15h8" stroke="#7fbcff" stroke-width="2.5" stroke-linecap="round" opacity="0.65"/>
</svg>
`,
    },
  ],
};

const codeC: ProjectTemplate = {
  id: "code-c",
  name: "C with a shared library",
  type: "code",
  description: "Build a program that links libgreeter.so at runtime, from the Tools screen.",
  entry: "forge.build.json",
  files: [
    {
      path: "forge.build.json",
      content: `${JSON.stringify(
        {
          version: 1,
          language: "c",
          kind: "executable",
          sources: ["src/main.c"],
          includeDirs: ["lib"],
          libraries: [{ name: "greeter", sources: ["lib/greeter.c"], includeDirs: ["lib"] }],
          output: "build/app",
        },
        null,
        2,
      )}\n`,
    },
    {
      path: "src/main.c",
      content: `#include <stdio.h>
#include "greeter.h"

int main(void) {
  const char *message = greet("Forge");
  if (message == NULL) return 1;
  printf("%s\\n", message);
  return 0;
}
`,
    },
    {
      path: "lib/greeter.h",
      content: `#ifndef FORGE_GREETER_H
#define FORGE_GREETER_H

const char *greet(const char *name);

#endif
`,
    },
    {
      path: "lib/greeter.c",
      content: `#include "greeter.h"
#include <stdio.h>

const char *greet(const char *name) {
  static char buffer[160];
  snprintf(buffer, sizeof buffer, "Hello, %s — this line came from libgreeter.so", name);
  return buffer;
}
`,
    },
  ],
};

export const TEMPLATES: ProjectTemplate[] = [blankWeb, landingWeb, nativeHello, codeC];

export function templateById(id: TemplateId): ProjectTemplate {
  return TEMPLATES.find((template) => template.id === id) ?? blankWeb;
}

export const PROJECT_METADATA_FILE = "project.json";
