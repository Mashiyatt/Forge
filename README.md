# Forge

A mobile-first development environment for Android, built with Tauri 2, Rust, React,
TypeScript, Vite and CodeMirror 6.

> **Status of this checkout.** The application source is complete and the frontend
> (editor, project manager, both preview engines, toolchains screen, export, settings) is
> type-checked, unit-tested (47 tests) and exercised in a real Chromium session. The Rust
> backend compiles for `aarch64-linux-android`, and this checkout produced a real, signed,
> installable APK with JDK 17, Android SDK 37, NDK 27.2 and Gradle 9.9.2: 7.8 MB,
> `arm64-v8a` only, signed with an ephemeral debug key and verified with `apksigner`.
> The GitHub workflow builds the same APK for all four ABIs and signs it with your release
> key when the four secrets are set. The APK was not installed on a device, and the workflow
> itself was not run here. See [Building for Android](#building-for-android) and
> [Testing](TESTING.md) for exactly what was and was not verified.

## What works

| Area | Implementation |
| --- | --- |
| Home | Branding, new/open project, recent projects, live counts, empty state |
| Projects | Create from templates, rename, delete (with confirmation setting), export, reopen |
| Files | Tree explorer, folders, create file/folder, rename, delete, open in tabs |
| Editor | CodeMirror 6, HTML/CSS/JS/JSON highlighting, line numbers, folding, search & replace, autocomplete, undo/redo, multiple tabs, dirty markers, save |
| Touch editing | Accessory bar (`{} () [] <> / ; : " ' =`), indent/outdent, undo/redo, find; visual-viewport sizing so the keyboard does not cover the line |
| Web preview | Assembled project loaded in the system WebView (sandboxed iframe), inlined local CSS/JS, local assets, manual + debounced refresh, viewport presets, rotation, error and warning reporting |
| Native-style preview | Declarative JSON screen parser + renderer for Container, Column, Row, Text, Button, TextField, Image, Spacer, ScrollView, with validation errors and interactive buttons |
| Layout | Bottom navigation and full-screen editor/preview on phones; navigation rail, explorer and draggable editor/preview split from 900 px |
| Settings | Dark/light theme, editor font size, tab size, auto refresh, default preview engine, accessory bar, delete confirmation, about |
| Toolchains | Pinned Python/Node/Zig installer (streamed download, SHA-256 check, safe extraction), host compiler detection, `forge.build.json` validation, C/C++ shared-library builds linked with an rpath |
| Export | Website export: desktop asks for a folder, Android writes to the app's export directory; ZIP download in the browser development build |
| Persistence | Rust filesystem storage on device, IndexedDB in the browser development build |

## Architecture

```
src/                        React UI (Vite)
  App.tsx                   shell, navigation, error boundary
  store.tsx                 single store: projects, tabs, buffers, preview scheduling
  components/
    CodeEditor.tsx          CodeMirror view + per-file EditorState cache
    AccessoryBar.tsx        touch key bar
    editorBridge.ts         toolbar → live editor commands
    Explorer.tsx            file tree + file operations
    EditorTabs.tsx          tab strip + unsaved-close dialog
    WebPreview.tsx          web preview chrome (device, refresh, errors)
    NativePreview.tsx       native-style preview chrome, issues, interaction log
    NativeRenderer.tsx      JSON layout renderer
    ToolchainsScreen.tsx    runtimes, detected tools, build plan, build/run output
    Home/Projects/Editor/Preview/Tools/Settings screens, dialogs, icons
  lib/
    paths.ts                project-relative path validation, tree building
    storage/{index,tauri,web}.ts   storage contract + two backends
    preview/assemble.ts     builds the preview document
    native/schema.ts        declarative UI parser/validator
    zip.ts                  dependency-free ZIP writer (browser export)
    toolchains/             catalog validation, build-manifest planner, Tauri client
    settings.ts, format.ts, templates.ts, types.ts

src-tauri/                  Rust backend
  src/lib.rs                plugin + command registration
  src/project.rs            project/file commands, export, atomic writes
  src/paths.rs              authoritative path normalisation + containment
  src/toolchain.rs          APK toolchain report; on-device APK build is not supported
  src/toolchains/           installer, archive safety, plan, process runner, commands
  toolchains.json           pinned runtime URLs, SHA-256 and executable paths
  tauri.conf.json           window, CSP, bundle, Android minSdk
  capabilities/default.json core + dialog permissions only
```

Outside `src-tauri/`:

```
.github/workflows/android.yml   JDK/SDK/NDK install, APK build, signing, artifact upload
scripts/sign-android.sh         zipalign, apksigner, verification, SHA-256 manifest
docs/ANDROID_SIGNING.md         keystore creation, secrets and verification steps
```

### Storage boundary

`ForgeStorage` (`src/lib/storage/index.ts`) is the only way the UI touches files:

- **`TauriStorage`** calls Rust commands. Rust owns the filesystem and re-validates
  every path, so the WebView never receives unrestricted filesystem access.
- **`WebStorage`** (IndexedDB) exists so the UI can be developed and reviewed in a
  browser. It implements the same contract, including directories.

Projects are ordinary folders: `project.json` (metadata) plus user files. Metadata is
hidden from the explorer and excluded from exports.

### Preview isolation

Web projects are assembled into one HTML document: local stylesheets and scripts are
inlined, local assets become `data:` URLs, and a small reporter forwards runtime errors to
the app. The document runs in an iframe with `sandbox="allow-scripts allow-forms
allow-modals allow-popups"` — **no `allow-same-origin`**, so project code has an opaque
origin and cannot reach the Tauri bridge or application state. Because `srcdoc` documents
inherit the app's CSP, `script-src` includes `'unsafe-inline'`; that is a deliberate
trade-off documented in `tauri.conf.json` and required for any project JavaScript to run.

The native-style engine never touches the web pipeline: it parses JSON, validates it, and
renders React elements. It is a *simulated native-style* layout renderer — not Android
View objects.

### Reliability and performance

- Saves are atomic (temp file + rename) in Rust.
- The editor is created once per project; each file keeps its own `EditorState`
  (document, selection, undo history) and scroll offset, so tab switches are lossless.
- Buffer updates reach the store after a short debounce; previews rebuild ~900 ms after
  typing stops, and only when automatic refresh is enabled.
- Closing a dirty tab, closing all tabs, deleting files with dirty buffers and switching
  projects with unsaved work all require confirmation. A `beforeunload` guard covers the
  browser development build.
- Text files are capped at 4 MB; binary assets are not editable but are copied on export.
- Failed project creation rolls back the created folder.

## Native-style UI format

A screen is a JSON document (`screen.forgeui`) with one root component:

```json
{
  "type": "Column",
  "style": { "padding": 20, "gap": 12, "backgroundColor": "#12151b" },
  "children": [
    { "type": "Text", "text": "Welcome to Forge", "style": { "fontSize": 24, "fontWeight": "bold" } },
    { "type": "Button", "text": "Get started", "style": { "backgroundColor": "#2d6cf6" } }
  ]
}
```

- **Components:** `Container`, `Column`, `Row`, `Text`, `Button`, `TextField`, `Image`,
  `Spacer`, `ScrollView`. Only containers accept `children`.
- **Style keys:** `padding`, `gap`, `width`, `height`, `backgroundColor`, `color`,
  `fontSize` (6–200), `fontWeight` (`normal|medium|semibold|bold`), `borderRadius`,
  `borderColor`, `borderWidth`, `align` (`start|center|end|stretch`), `justify`
  (`start|center|end|space-between|space-around`).
- **Validation:** invalid JSON, unknown component types, wrong property types,
  out-of-range values, illegal children and excessive nesting produce a list of
  `path — message` errors instead of crashing. Unknown style keys are ignored with a
  warning. Buttons log their press in the preview's interaction panel; text fields are
  editable.

## Language toolchains and native builds

Forge installs language runtimes from the internet and builds C projects that link shared
libraries at runtime.

### Catalog and installation

The catalog lives in [`src-tauri/toolchains.json`](src-tauri/toolchains.json) and is read by both
the UI and the Rust installer, so a URL or checksum cannot drift between them. Each entry pins an
exact archive, its SHA-256 and the executable paths inside it.

Installing runs entirely in Rust:

1. stream the HTTPS download to a temporary file, hashing while it streams;
2. reject a size or SHA-256 mismatch;
3. extract `tar.gz`/`tar.xz` with traversal, absolute-path and symlink/hard-link protection, plus
   entry-count and 2 GB uncompressed-size caps;
4. verify the declared executables exist;
5. move the result into `<app data>/runtimes/<id>/` and write a manifest.

Failed installs remove their staging directory. Removal only accepts catalog ids inside that
directory. The catalog currently ships pinned Linux x86_64 builds of Python 3.12, Node.js 22 and
Zig (a C/C++ compiler). Rust projects use the host's `cargo`; other hosts show the catalog but
the install buttons explain that no runtime targets them.

> **Android limitation.** Modern Android blocks executing downloaded ELF binaries from app
> storage. The installer and build manifest validation work on device, but running downloaded
> native runtimes requires a desktop build of Forge. This is a platform restriction, not a
> placeholder.

### `forge.build.json`

A build manifest describes sources, shared libraries and output:

```json
{
  "version": 1,
  "language": "c",
  "kind": "executable",
  "sources": ["src/main.c"],
  "includeDirs": ["lib"],
  "libraries": [
    { "name": "greeter", "sources": ["lib/greeter.c"], "includeDirs": ["lib"] }
  ],
  "output": "build/app"
}
```

| Field | Meaning |
| --- | --- |
| `language` | `c`, `python`, `node` or `rust` |
| `sources` | C sources, project-relative |
| `includeDirs` / `defines` | `-I` and `-D` arguments |
| `libraries[].name` | Link name; compiled to `build/lib/lib<name>.so` |
| `libraries[].sources` | Sources for that shared library |
| `linkLibraries` | External link names such as `m` |
| `kind` | `executable` (default) or `shared` |
| `output` | Must stay inside `build/` |
| `entry` | Script path for `python`/`node` |
| `runArgs` | Arguments passed when running |

**Dynamic linking.** Each declared library is compiled with `-shared -fPIC` into `build/lib`.
The program links it with `-L build/lib -l<name>` and an `$ORIGIN`-relative rpath, so it finds the
library when the build directory moves. Running sets `LD_LIBRARY_PATH` to the absolute library
directory. The "C with a shared library" project template is a complete example.

Builds only receive arguments derived from the validated manifest: no free-form flags, no shell,
project-relative paths only, outputs confined to `build/`, 180 s per compiler step, 30 s per run
(300 s for `cargo`), and 64 KB of captured output per stream. Sources and entries are re-checked
in Rust; the WebView never supplies a command.

Open **Tools** in the app to install runtimes, see detected compilers/interpreters, inspect the
validated plan and exact compiler commands, and build or run the open project. In the browser
development build the catalog and validation are shown, but install/build actions are disabled
with an explanation because there is no device backend.

## Getting started (browser development preview)

```bash
npm install
npm run dev        # http://localhost:3000
```

The browser build uses the IndexedDB backend and downloads exports as ZIP files. It is a
development surface, not the shipping target.

```bash
npm run typecheck
npm test
npm run build
```

### Desktop build (optional)

```bash
# Linux prerequisites: libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev patchelf
npm run tauri dev
npm run tauri build
```

## Building for Android

The [Android APK](.github/workflows/android.yml) workflow produces a real, installable APK. It
runs on pushes to `main`, on `v*` tags and manually from the Actions tab, and installs everything
the build needs:

- Temurin JDK 17
- Android SDK platforms `android-37.0` and `android-36`, build-tools `37.0.0` and `36.0.0`
  (a Tauri/AndroidX module still compiles against 36), platform-tools and NDK `27.2.12479018`
- Rust stable plus the four Android targets
- npm dependencies and Tauri's generated Gradle project

It then builds the release APK, zipaligns it with `-P 16`, signs and verifies it, and uploads the
`forge-android-apk` artifact. Signing is documented in
[docs/ANDROID_SIGNING.md](docs/ANDROID_SIGNING.md): four repository secrets sign with your own
key, or the workflow generates an ephemeral CI key (installable for testing, not publishable).

Local build:

```bash
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=$HOME/Android/Sdk
export NDK_HOME=$ANDROID_HOME/ndk/27.2.12479018

npm ci
npx tauri android init          # generates src-tauri/gen/android (git-ignored)
npx tauri android dev           # run on a device or emulator
npx tauri android build --apk   # release APK
scripts/sign-android.sh \
  src-tauri/gen/android/app/build/outputs/apk/universal/release \
  artifacts/android
```

The same chain was executed for this checkout on Linux (arm64 only):

```
npx tauri android build --apk --target aarch64
  → app-universal-release-unsigned.apk (7,764,868 bytes)
scripts/sign-android.sh … artifacts/android
  → forge-universal-0.1.0-debug.apk (7,826,663 bytes, arm64-v8a)
    APK signature v2 + v3 verified, SHA-256 d178a115…f851d2
```

The artifact is installable but debug-signed; publishable builds need the four repository
secrets described in [docs/ANDROID_SIGNING.md](docs/ANDROID_SIGNING.md). It was not installed
on a device here. On a memory-constrained machine, cap Gradle with
`org.gradle.jvmargs=-Xmx1800m` and `org.gradle.workers.max=1`.

`bundle.android.minSdkVersion` is 24. Tauri's Android activity uses the system WebView and
resizes for the software keyboard; the frontend additionally sizes itself from
`window.visualViewport`.

## Website export

- **Desktop:** a native folder picker (Tauri dialog plugin) asks where to write; Forge
  creates a folder named after the project.
- **Android:** the dialog plugin does not expose a Storage Access Framework *folder*
  picker, so the export is written to
  `<app data>/exports/<project-slug>-<timestamp>/`. The destination path is shown in the
  confirmation toast. Copying it to shared storage (or sharing it) is a planned
  improvement, listed under limitations.
- **Browser development build:** a `.zip` containing the project.

Exports contain every project file except `project.json`, dotfiles and nested build
metadata; relative paths and local assets are preserved. Native-style projects are
rejected with an explanation rather than exporting a meaningless bundle.

## APK builds inside Forge

Forge does not bundle a JDK, Android SDK, Gradle or NDK, so the in-app APK action remains
explicitly unimplemented. `src-tauri/src/toolchain.rs` probes `JAVA_HOME`,
`ANDROID_HOME`/`ANDROID_SDK_ROOT`, Gradle and the NDK, and `build_apk()` always returns
`{ implemented: false, message: … }`. It never writes a file that claims to be an APK.

Real builds happen in the [Android APK](.github/workflows/android.yml) workflow using Gradle and
the NDK, and the signed artifact is uploaded from there. Building a several-gigabyte toolchain
inside an Android app is not practical: Android restricts executing downloaded binaries, and the
APK pipeline would duplicate what CI already does reproducibly. The job and its signing setup are
documented in [docs/ANDROID_SIGNING.md](docs/ANDROID_SIGNING.md).

## Security model

- All project paths are normalised in TypeScript for fast feedback and re-validated in
  Rust; `safe_join` canonicalises existing parents and rejects traversal, absolute paths,
  control characters and symlink escapes.
- No shell execution and no arbitrary command surface. Only the commands registered in
  `lib.rs` are exposed.
- Tauri capabilities are limited to `core:default` and `dialog:default`.
- The preview iframe has an opaque origin and no access to the Tauri IPC bridge.
- No API keys or secrets exist in the project; no network calls are made by the app shell.

## Dependencies

**npm runtime:** React 18, CodeMirror 6 (`state`, `view`, `commands`, `search`,
`autocomplete`, `language`, `lang-html`, `lang-css`, `lang-javascript`, `lang-json`,
`lang-cpp`, `lang-python`, `lang-rust`, `@lezer/highlight`), `@tauri-apps/api`.

**npm dev:** Vite 5, `@vitejs/plugin-react`, TypeScript 5.6, Vitest 2, `@types/node`,
`@types/react`, `@types/react-dom`, `@tauri-apps/cli` 2.

**Rust:** `tauri` 2, `tauri-plugin-dialog` 2, `serde`, `serde_json`; toolchain installer:
`ureq` (rustls), `sha2`, `tar`, `flate2`, `xz2`; build dependency `tauri-build` 2.

## Known limitations

- **No Android device/emulator verification.** A signed APK was built and its manifest,
  signature and native library were verified with SDK tools, but installing and launching it
  on hardware remains a device-verification item, as do keyboard behaviour, the system WebView
  preview, the back button, SAF and file access.
- The desktop Tauri crate was not linked here (missing WebKitGTK/GTK development packages).
  The crate does compile for `aarch64-linux-android` as part of the APK build, so the command
  layer is compiler-checked but was not executed at runtime. The toolchain core is unit tested
  and was run end to end against the network (install, compile, link, run).
- **Downloaded toolchains cannot execute on Android.** The platform blocks running ELF binaries
  from app storage, so runtime installation and native builds are desktop features. The catalog
  contains pinned Linux x86_64 artifacts only; macOS, Windows and Android hosts show the catalog
  with an explicit unavailability note.
- Rust projects require `cargo` on the host; no Rust runtime is downloaded by the catalog yet.
  C, Python and Node.js can be installed from the pinned catalog.
- Builds are intentionally restricted to validated manifest fields; there is no free-form
  compiler flag or shell command input.
- Android export writes to app-private storage rather than a user-chosen SAF location.
- Preview inlining covers text assets (HTML/CSS/JS/JSON/SVG and similar). There is no
  binary import pipeline, so raster images are not yet supported in projects.
- ES module scripts with relative imports are left as references and warned about; the
  preview does not implement a module resolver.
- `localStorage`/`sessionStorage` inside previewed projects fail (opaque origin), by
  design; runtime errors are surfaced in the preview banner.
- One `EditorState` per open file is kept in memory. Very large projects with hundreds of
  tabs would grow memory; the 4 MB file cap bounds this in practice.
- No multi-cursor or Vim keymap, no collaboration, no terminal, no Git.
- Browser development storage is ephemeral in the cloud preview used for QA; normal
  browsers persist IndexedDB.

See [TESTING.md](TESTING.md) for the verification record and the on-device checklist.