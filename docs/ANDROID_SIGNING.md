# Android builds and signing

The `Android APK` GitHub Actions workflow builds a real, installable Forge APK. It installs
JDK 17, the Android SDK (platforms `android-37.0` and `android-36`, build-tools `37.0.0`
and `36.0.0`) and NDK `27.2.12479018`, adds the four Rust Android targets, generates Tauri's Gradle project and runs:

```bash
npx tauri android build --apk
```

The unsigned universal APK is then zipaligned, signed and verified with `apksigner` before it
is uploaded as the `forge-android-apk` artifact. No APK is ever committed or produced by the
desktop app itself.

## Signing modes

| Mode | When | Installable | Publishable |
| --- | --- | --- | --- |
| Release key | `ANDROID_KEYSTORE_BASE64` (or `ANDROID_KEYSTORE_PATH` locally) is set | yes | yes |
| Ephemeral CI key | No keystore is configured | yes | **no** |

Without a keystore the workflow generates a throwaway key for the run and labels the artifact
`*-debug.apk`. It installs for testing, but Android will reject updates between runs because the
certificate changes and it cannot be uploaded to Google Play.

## Repository secrets

Add these under **Settings → Secrets and variables → Actions**:

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | The `.jks` file, base64 encoded |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | Key alias inside the keystore |
| `ANDROID_KEY_PASSWORD` | Key password (often the same as the keystore password) |

Generate the keystore once, outside the repository:

```bash
keytool -genkeypair -v \
  -keystore forge-release.jks \
  -alias forge \
  -keyalg RSA -keysize 2048 -validity 10000
```

Base64-encode it for the secret (Linux/macOS):

```bash
base64 -w0 forge-release.jks > forge-release.jks.b64   # macOS: base64 -i forge-release.jks -o forge-release.jks.b64
```

Then put the contents of `forge-release.jks.b64` in `ANDROID_KEYSTORE_BASE64`. The workflow
never prints the keystore, passwords or base64 value.

Back up the keystore and its passwords somewhere safe. Losing the key means you cannot update an
app that was published outside Google Play. If you use Google Play App Signing, Google holds the
distribution key and this keystore is only the upload key (which can be reset).

## Verify a downloaded APK

```bash
cd artifacts/android
sha256sum -c SHA256SUMS.txt
"$ANDROID_HOME/build-tools/37.0.0/apksigner" verify --print-certs forge-universal-0.1.0-release.apk
adb install -r forge-universal-0.1.0-release.apk
```

Compare the certificate's SHA-256 digest with the one printed in the workflow's job summary.
`aapt2 dump badging <apk>` shows the package id, version and SDK levels.

## Build and sign locally

Prerequisites: JDK 17 (`JAVA_HOME`), Android SDK with platforms `android-37.0` and
`android-36`, build-tools `37.0.0` and `36.0.0`, and NDK `27.2.12479018`, the four Rust Android targets, and `npm ci`.

```bash
export JAVA_HOME=/path/to/jdk-17
export ANDROID_HOME=$HOME/Android/Sdk
export NDK_HOME=$ANDROID_HOME/ndk/27.2.12479018
export ANDROID_BUILD_TOOLS=37.0.0

npx tauri android init          # generates src-tauri/gen/android (git-ignored)
npx tauri android build --apk

ANDROID_KEYSTORE_PATH=$PWD/forge-release.jks \
ANDROID_KEYSTORE_PASSWORD=… \
ANDROID_KEY_ALIAS=forge \
ANDROID_KEY_PASSWORD=… \
scripts/sign-android.sh \
  src-tauri/gen/android/app/build/outputs/apk/universal/release \
  artifacts/android
```

Omit the `ANDROID_KEY*` variables to produce a debug-signed APK for local testing. The script
aligns with `zipalign -P 16`, signs with `apksigner`, verifies the result, checks that the arm64
native library is present and writes `SHA256SUMS.txt`.

## Why the workflow installs its own toolchain

APK compilation needs a JDK, Android SDK build-tools, Gradle, the NDK and Rust cross-compilation
for four ABIs. Forge does not bundle these on the device: Android restricts executing downloaded
toolchains from app storage, and the download is several gigabytes. Building in CI keeps the
reproducible, signed artifact on a machine that can actually run Gradle.