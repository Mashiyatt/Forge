#!/usr/bin/env bash
# Align and sign Tauri Android APKs, then verify the signature.
#
# Usage:
#   scripts/sign-android.sh <apk-dir> <output-dir> [version]
#
# Signing key (choose one):
#   ANDROID_KEYSTORE_PATH + ANDROID_KEYSTORE_PASSWORD (+ ANDROID_KEY_ALIAS,
#   ANDROID_KEY_PASSWORD)   use an existing keystore.
#   ANDROID_KEYSTORE_BASE64  decode a base64 keystore (used by CI); the other
#                            ANDROID_KEY* variables are required too.
#   (neither)                generate a throwaway debug keystore. The APK is
#                            installable for testing but must not be published.
#
# Passwords are passed to apksigner through environment variables, never on the
# command line, and are not printed.
set -euo pipefail

if [[ $# -lt 2 ]]; then
  echo "usage: $0 <apk-dir> <output-dir> [version]" >&2
  exit 2
fi

APK_DIR=$1
OUT_DIR=$2
VERSION=${3:-$(node -p "require('./package.json').version")}
BUILD_TOOLS_DIR=${ANDROID_BUILD_TOOLS_DIR:-${ANDROID_HOME:-}/build-tools/${ANDROID_BUILD_TOOLS:-37.0.0}}
ZIPALIGN="$BUILD_TOOLS_DIR/zipalign"
APKSIGNER="$BUILD_TOOLS_DIR/apksigner"

for tool in "$ZIPALIGN" "$APKSIGNER"; do
  if [[ ! -x $tool ]]; then
    echo "Missing Android build tool: $tool (set ANDROID_HOME/ANDROID_BUILD_TOOLS)" >&2
    exit 1
  fi
done

shopt -s nullglob
CANDIDATES=("$APK_DIR"/*-unsigned.apk "$APK_DIR"/*-release.apk)
if [[ ${#CANDIDATES[@]} -eq 0 ]]; then
  echo "No release APKs found in $APK_DIR" >&2
  exit 1
fi

TEMP_KEYSTORE=
cleanup() {
  [[ -n $TEMP_KEYSTORE ]] && rm -f "$TEMP_KEYSTORE"
}
trap cleanup EXIT

KEYSTORE=${ANDROID_KEYSTORE_PATH:-}
KEY_ALIAS=${ANDROID_KEY_ALIAS:-androiddebugkey}
export FORGE_KS_PASS=${ANDROID_KEYSTORE_PASSWORD:-android}
export FORGE_KEY_PASS=${ANDROID_KEY_PASSWORD:-$FORGE_KS_PASS}

if [[ -n ${ANDROID_KEYSTORE_BASE64:-} ]]; then
  umask 077
  KEYSTORE="${RUNNER_TEMP:-/tmp}/forge-release.jks"
  printf '%s' "$ANDROID_KEYSTORE_BASE64" | base64 --decode > "$KEYSTORE"
  SIGNING=release
elif [[ -n $KEYSTORE && -f $KEYSTORE ]]; then
  SIGNING=release
else
  umask 077
  TEMP_KEYSTORE="${RUNNER_TEMP:-/tmp}/forge-ci-$RANDOM.jks"
  KEYSTORE=$TEMP_KEYSTORE
  KEY_ALIAS=androiddebugkey
  FORGE_KS_PASS=android
  FORGE_KEY_PASS=android
  keytool -genkeypair -keystore "$KEYSTORE" -storepass android -keypass android \
    -alias "$KEY_ALIAS" -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Forge CI, O=Forge, C=US" >/dev/null 2>&1
  SIGNING=debug
fi

mkdir -p "$OUT_DIR"
rm -f "$OUT_DIR"/SHA256SUMS.txt "$OUT_DIR"/signing-kind.txt
echo "$SIGNING" > "$OUT_DIR/signing-kind.txt"

for apk in "${CANDIDATES[@]}"; do
  base=$(basename "$apk" .apk)
  base=${base%-unsigned}
  abi=${base#app-}
  abi=${abi%-release}
  out="$OUT_DIR/forge-${abi}-${VERSION}-${SIGNING}.apk"
  aligned="$OUT_DIR/.${abi}.aligned.apk"

  "$ZIPALIGN" -P 16 -f 4 "$apk" "$aligned"
  "$APKSIGNER" sign \
    --ks "$KEYSTORE" \
    --ks-key-alias "$KEY_ALIAS" \
    --ks-pass "env:FORGE_KS_PASS" \
    --key-pass "env:FORGE_KEY_PASS" \
    --out "$out" \
    "$aligned"
  rm -f "$aligned"

  "$APKSIGNER" verify --print-certs "$out" > "$out.certs.txt"
  # Capture the listing first: under `pipefail`, grep -q exiting early can make
  # unzip fail with SIGPIPE even when the pattern matched.
  listing=$(unzip -l "$out")
  if ! grep -q 'lib/arm64-v8a/' <<<"$listing"; then
    echo "Missing arm64 native library in signed APK: $out" >&2
    exit 1
  fi
  (cd "$OUT_DIR" && sha256sum "$(basename "$out")" >> SHA256SUMS.txt)
  echo "Signed $(basename "$out") with the $SIGNING key"
done

cat "$OUT_DIR"/*.certs.txt | grep -m1 "SHA-256 digest" || true