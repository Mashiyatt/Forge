# Forge — testing report

Date: 2026-12-02 · Environment: Linux container, 2 vCPU / 4 GB RAM, Node 24.22, npm 11.19.
This session installed Temurin JDK 17.0.21.1, Android SDK platform 37.0 (and 36), build-tools
37.0.0 (and 36.0.0), NDK 27.2.12479018 and Gradle 9.9.2 under `/tmp`, without root. No Android
device or emulator was available. This report separates what was executed from what remains
unverified.

## Automated checks (executed)

| Check | Command | Result |
| --- | --- | --- |
| TypeScript build | `npm run typecheck` (`tsc -b`) | pass, 0 errors |
| Unit tests | `npm test` (Vitest) | **47 passed / 47** in 7 files |
| Production bundle | `npm run build` | pass (`dist/assets` 1,044 kB JS, 31 kB CSS) |
| Rust formatting/parse | `rustfmt --check` on all touched Rust files | clean |
| Rust core tests | `cargo test` in an isolated crate including `paths.rs` and every `toolchains/` module | **23 passed / 23** |
| Toolchain end-to-end | `cargo run --bin e2e` (real download, compile, link, run) | pass — see below |
| Signing script syntax | `bash -n scripts/sign-android.sh` | clean |
| Workflow YAML | parsed with `js-yaml` | valid |
| Android APK build | `npx tauri android build --apk --target aarch64` | pass, APK produced |
| APK signing/verification | `scripts/sign-android.sh` | pass, signature v2 + v3 verified |
| Web server | Vite dev server on `0.0.0.0:3000` | HTTP 200 on loopback and the preview host |

### Unit test coverage

- `src/lib/paths.test.ts` (11): traversal/absolute-path rejection, separator and `./`
  normalisation, control-character and trailing-dot rejection, depth limits, reference
  resolution for local/absolute/data/`#`/escaping refs, project id slugs, file tree
  nesting, language mapping.
- `src/lib/native/schema.test.ts` (9): valid documents, invalid JSON, empty input, unknown
  components, children on leaves, style validation paths, required `text`/`src`, every
  component type, nesting cap.
- `src/lib/preview/assemble.test.ts` (7): CSS/JS inlining, asset rewriting, missing entry,
  missing asset warnings, `</script>` escaping, error reporter injection, nested entry
  paths, module-script warning.
- `src/lib/zip.test.ts` (4): CRC-32 correctness, ZIP local header and end-of-central
  directory, UTF-8 names/content, 200 kB payload.
- `src/lib/settings.test.ts` (4): defaults for garbage, clamping, unknown theme, booleans.
- `src/lib/toolchains/catalog.test.ts` (5): catalog shape validation, HTTPS/checksum
  requirements, duplicate ids, unsupported platforms, host detection.
- `src/lib/toolchains/manifest.test.ts` (7): defaults, invalid JSON, unknown fields,
  output escaping `build/`, duplicate library names, missing sources, shared-library
  commands with `-fPIC`, `-L`/`-l` and the `$ORIGIN` rpath, Python/Node/Rust run plans.

### Toolchain end-to-end (executed)

`cargo run --bin e2e` used the real `toolchains/` modules against the network:

1. `install::install` downloaded the pinned Zig 0.17.1 archive over HTTPS, hashed it while
   streaming, matched the catalog SHA-256, extracted the `tar.xz` safely, verified the
   declared `zig` executable and recorded the install manifest.
2. `manifest::plan` produced the two compiler steps for a C project with one shared library.
3. `exec::run` invoked the installed `zig cc`, which compiled
   `build/lib/libgreeter.so` (`-shared -fPIC`) and `build/app`
   (`-L build/lib -lgreeter -Wl,-rpath,$ORIGIN/lib`).
4. The program ran **without** `LD_LIBRARY_PATH` and printed
   `Hello Forge from libgreeter.so`, exit code 0 — the embedded rpath resolved the shared
   library at runtime.

Not exercised: installing through the Tauri IPC command layer (the catalog installer, planner
and process runner were executed directly, as the desktop crate cannot run here).

## Android APK (built and signed)

```
npx tauri android init
npx tauri android build --apk --target aarch64
ANDROID_HOME=/tmp/android-sdk ANDROID_BUILD_TOOLS=37.0.0 \
  bash scripts/sign-android.sh \
  src-tauri/gen/android/app/build/outputs/apk/universal/release artifacts/android
```

| Property | Value |
| --- | --- |
| Unsigned APK | `app-universal-release-unsigned.apk`, 7,764,868 bytes |
| Signed APK | `artifacts/android/forge-universal-0.1.0-debug.apk`, 7,826,663 bytes |
| SHA-256 | `d178a115c51776a365e36b50b5ffa3e727b2321031895acc18bb17baf8f851d2` |
| Signature | APK Signature Scheme v2 and v3 verified (`apksigner verify`) |
| Signer | ephemeral CI key (`CN=Forge CI`), because no repository secrets were provided |
| Package | `dev.forge.ide`, versionName `0.1.0`, versionCode `1000` |
| SDK | minSdk 24, targetSdk 37, compileSdk 37 |
| Native code | `classes.dex` (1.49 MB) + `lib/arm64-v8a/libforge_lib.so` (6.07 MB) |
| Permissions | `android.permission.INTERNET` only (from `aapt2 dump badging`) |

The APK is a real installed-package format, not a renamed archive: `aapt2` reads its manifest,
`apksigner` verifies its signature, and it contains the compiled Android library for the
built ABI. It was **not installed on a device**, and the GitHub Actions workflow itself was
**not run** (no push/secrets authorization); the workflow's command chain is what was executed locally.

The build initially failed for two real reasons, both fixed in the source:

- a borrow error in `project.rs` (`entry.path()` temporary) that only surfaced when the crate
  was compiled for Android;
- `scripts/sign-android.sh` reported a missing arm64 library because `grep -q` closed the
  `unzip` pipe early under `pipefail`; the listing is now captured before matching.

This sandbox (4 GB) also needed a capped Gradle heap (`org.gradle.jvmargs=-Xmx1800m`,
one worker) because an idle Gradle daemon plus a Kotlin compile exceeded memory; that setting
lives only in the git-ignored generated project and is not required on a CI runner.

## Browser functional pass (executed in Chromium)

The app was served by Vite and driven through Playwright at a narrow phone viewport.

| Scenario | Observed result |
| --- | --- |
| Fresh launch | Home renders, counts at 00, empty-state copy and CTA |
| Create web project from template | Editor opens `index.html`, one tab, project name in the bar |
| Type in editor | Text appears, line/column updates, tab and status bar show **Unsaved changes** |
| Save | Status becomes **Saved · just now**, dirty markers clear |
| Web preview | `<h1>Built on Forge</h1>`, body background `rgb(20, 23, 28)` from `styles.css`, button script produced “Hello from Forge — tap 1” |
| Manual refresh | Preview rebuilt, heading still correct |
| Device/orientation & auto-refresh controls | Present and wired (auto toggle reflected in settings state) |
| Native-style project from template | `screen.forgeui` rendered: heading, subtitle, SVG image, text field, two buttons |
| Native interaction | Clicking “Get started” appended `Button "Get started" pressed` to the interaction log |
| Invalid native JSON | `1 layout error — root.type Unknown component "Bogus"`; render blocked, app intact |
| Web preview on a native project | Explains that no `.forgeui` screen exists (and the inverse is handled by “Create index.html”) |
| File create | `notes.txt` created, opened in a new tab |
| File rename | Tab and status path updated to `notes-renamed.txt` |
| File delete | Tab closed, removed from tree, no orphan tree rows |
| Project rename | List row updated to `qa-native-renamed` |
| Unsaved project switch | Dialog “1 open file has unsaved changes” with Cancel / Discard and open |
| Unsaved tab close | Dialog with Cancel / Discard / Save & close; Cancel keeps the tab |
| Export website | Download `qa-web.zip`, toast “Exported 3 files”; archive contains `index.html`, `script.js`, `styles.css` with correct content and no `project.json` |
| Light theme | `data-theme=light`, body `rgb(246, 247, 249)` |
| Font size setting | Stepper to 17 px, editor scroller computed to `17px` without reload |
| Settings persistence | `forge.settings.v1` written to storage with the edited values |
| Accessory bar | Appears on focus; `{}` insertion produced `{x}` with the cursor between braces |
| Split layout (1280 px) | Rail visible, splitter present, preview mounted; drag resized the editor pane (541 → 577 px) |
| Create “C with a shared library” project | Editor opens `src/main.c` with C highlighting and `C` in the status bar; template includes `forge.build.json`, `lib/greeter.c`, `lib/greeter.h` |
| Tools screen (catalog) | Python 3.12.16, Node.js 22.23.5 and Zig 0.17.1 with size and `LINUX-X86_64`; Install disabled with the browser-backend banner |
| Tools screen (build plan) | `C · executable · 1 source(s) · 1 shared library`; output `build/app`, libraries `build/lib`; commands for `libgreeter.so`, the `-L`/`-lgreeter`/rpath link, run command and `LD_LIBRARY_PATH` |
| Disabled actions | Install/Build/Run are disabled in the browser build and dimmed; no Tauri call is attempted |
| Console | No application errors; only a favicon 404 |

A screenshot of the Tools screen is in `qa/toolchains.png`; earlier screenshots of the phone
editor, native preview and split view are also in `qa/`.

## Not verified (and why)

- **Installing the APK on hardware**: no device or emulator. The APK's manifest, signature and
  native library were verified with SDK tools, but install and launch were not.
- **The GitHub Actions workflow end to end**: not run (no push/secrets authorization in this
  environment). Its exact commands were executed locally, including `android init`,
  `tauri android build --apk` and the signing script.
- **Tauri runtime behaviour**: the crate compiles for `aarch64-linux-android` (the APK build
  proves it), but the desktop crate cannot link here without WebKitGTK/GTK development
  packages, so the IPC command layer was not exercised at runtime.
- **Toolchain installation through the app UI**: the Rust installer, planner and process runner
  were executed directly and passed; the same actions through Tauri commands were not run.
- **Downloaded toolchains on Android**: Android blocks executing downloaded ELF binaries from
  app storage. The catalog and build-plan validation work on device, but running them is a
  desktop feature. No Android runtime is claimed.
- **Project persistence across app restarts**: the cloud browser used for QA discards all
  origin storage on navigation. Persistence logic is standard IndexedDB transactions in the
  test backend and atomic filesystem writes in Rust, but cross-restart behaviour could not be
  observed here.
- **Android keyboard insets, back button, SAF export, system WebView preview**: require a
  device. The editor uses `visualViewport` sizing and Tauri's Android activity resizes the
  WebView; both are untested on hardware.
- **Tauri CSP applied to `srcdoc`**: the dev server does not inject the Tauri CSP, so the
  production CSP was reviewed but not executed.

## On-device checklist (install `forge-universal-0.1.0-debug.apk`)

1. Create a web project; force-stop and relaunch; confirm it is still listed and opens.
2. Edit `index.html`, save, relaunch, confirm content survives.
3. Open several files, switch tabs, confirm cursor/selection/scroll/undo are preserved.
4. Focus the editor, confirm the keyboard does not cover the caret and the accessory bar
   sits above it; dismiss the keyboard and confirm layout restores.
5. Preview the web project, confirm CSS/JS/assets render inside the Android System WebView;
   rotate the device.
6. Preview the native template, tap a button, confirm the interaction log updates.
7. Break the JSON, confirm the error list, then fix it and confirm the render returns.
8. Export a website and confirm the reported destination exists on the device filesystem.
9. Rotate to landscape in the editor and in both previews.
10. Background the app while a file is dirty, return, confirm the buffer is intact; try the
    system back gesture and confirm no silent data loss.
11. Open **Tools**: the catalog should load; installing or running a downloaded runtime should
    show the documented Android limitation rather than failing silently.