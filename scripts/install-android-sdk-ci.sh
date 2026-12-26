#!/usr/bin/env bash
# Same official, checksum-pinned SDK tools as the APK workflow.
set -euo pipefail
mode="${1:?build or verify}"
if [[ "$mode" != "build" && "$mode" != "verify" ]]; then exit 1; fi
sdk="${RUNNER_TEMP:?}/fusatour-android-sdk"
tools="$RUNNER_TEMP/fusatour-tools"
mkdir -p "$sdk/cmdline-tools" "$tools"
curl -fsSL --retry 3 https://dl.google.com/android/repository/commandlinetools-linux-13114758_latest.zip -o "$tools/cmdline.zip"
echo "5fdcc763663eefb86a5b8879697aa6088b041e70  $tools/cmdline.zip" | sha1sum -c -
unzip -q "$tools/cmdline.zip" -d "$tools"
mv "$tools/cmdline-tools" "$sdk/cmdline-tools/19.0"
packages=('build-tools;36.0.0')
if [[ "$mode" == "build" ]]; then packages+=('platforms;android-37.0'); fi
set +o pipefail
yes | "$sdk/cmdline-tools/19.0/bin/sdkmanager" --sdk_root="$sdk" "${packages[@]}"
set -o pipefail
if [[ "$mode" == "build" ]]; then test -f "$sdk/platforms/android-37.0/android.jar"; fi
test -x "$sdk/build-tools/36.0.0/aapt"
test -x "$sdk/build-tools/36.0.0/apksigner"
echo "ANDROID_HOME=$sdk" >> "${GITHUB_ENV:?}"
echo "ANDROID_SDK_ROOT=$sdk" >> "$GITHUB_ENV"
