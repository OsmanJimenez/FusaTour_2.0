#!/usr/bin/env bash
# Disposable AOSP only: actual native immutable media and signed OTA runtime QA.
# Never connect to a personal device; never upload credentials or production data.
set -euo pipefail
log="$RUNNER_TEMP/fusatour-runtime.log"
touch "$log"
unavailable() {
  echo "Android runtime test unavailable: $1 (APK compilation is not device validation)." | tee -a "$log"
  echo "status=unavailable" >> "$GITHUB_OUTPUT"
  echo "reason=$1" >> "$GITHUB_OUTPUT"
  [[ "${REQUIRE_ANDROID_RUNTIME:-0}" != 1 ]] || exit 1
  exit 0
}
[[ -c /dev/kvm ]] || unavailable no-kvm
sudo chmod a+rw /dev/kvm || unavailable no-kvm
sdk="${ANDROID_HOME:?}"
manager="$sdk/cmdline-tools/19.0/bin/sdkmanager"
export ANDROID_USER_HOME="$RUNNER_TEMP/fusatour-avd-user"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
mkdir -p "$ANDROID_AVD_HOME"
set +o pipefail
if ! yes | "$manager" --sdk_root="$sdk" emulator platform-tools >> "$log" 2>&1; then
  unavailable sdk-unavailable
fi
image=""
api=""
for candidate in 35 34; do
  candidate_image="system-images;android-$candidate;default;x86_64"
  if yes | "$manager" --sdk_root="$sdk" "$candidate_image" >> "$log" 2>&1; then
    image="$candidate_image"
    api="$candidate"
    break
  fi
  echo "Official API $candidate AOSP image unavailable, checking fallback." | tee -a "$log"
done
set -o pipefail
[[ -n "$image" ]] || unavailable sdk-unavailable
if ! echo no | "$sdk/cmdline-tools/19.0/bin/avdmanager" create avd --force \
  --name fusatour_runtime --package "$image" --device pixel_5 >> "$log" 2>&1; then
  unavailable sdk-unavailable
fi
export PATH="$sdk/platform-tools:$PATH"
memory=2048
host_ram_kib=$(awk '/^MemTotal:/ {print $2}' /proc/meminfo)
if [[ "$host_ram_kib" -ge 6291456 ]]; then memory=3072; fi
echo "Starting disposable Android API $api emulator, $memory MiB guest RAM." | tee -a "$log"
"$sdk/emulator/emulator" -avd fusatour_runtime -no-window -gpu swiftshader_indirect \
  -no-audio -no-snapshot -no-boot-anim -memory "$memory" -cores 2 -accel on >> "$log" 2>&1 &
emulator_pid=$!
cleanup() {
  if [[ -n "${serial:-}" ]]; then adb -s "$serial" emu kill >> "$log" 2>&1 || true; fi
  kill "$emulator_pid" 2>/dev/null || true
}
trap cleanup EXIT
timeout 240 adb wait-for-device || unavailable boot-failed
mapfile -t devices < <(adb devices | awk '$2=="device" { print $1 }')
[[ "${#devices[@]}" == 1 && "${devices[0]}" =~ ^emulator-[0-9]+$ ]] || unavailable boot-failed
serial="${devices[0]}"
adb_cmd() { adb -s "$serial" "$@"; }
[[ "$(adb_cmd shell getprop ro.kernel.qemu | tr -d '\r')" == "1" ||
   "$(adb_cmd shell getprop ro.boot.qemu | tr -d '\r')" == "1" ]] || unavailable boot-failed
boot=""
for attempt in {1..90}; do
  boot=$(adb_cmd shell getprop sys.boot_completed | tr -d '\r' || true)
  [[ "$boot" == 1 ]] && break
  kill -0 "$emulator_pid" 2>/dev/null || unavailable boot-failed
  sleep 4
done
[[ "$boot" == 1 ]] || unavailable boot-failed
adb_cmd shell pm path android | grep -q '^package:' || unavailable boot-failed


# Isolate launcher on disposable AOSP after the observed Quickstep ANR in prior apps.
# Never suppress app ANRs or hide a failed UI interaction.
adb_cmd shell am force-stop com.android.launcher3 || true
sleep 4
adb_cmd shell svc wifi disable
adb_cmd shell svc data disable
adb_cmd shell settings get global wifi_on | tee -a "$log"
adb_cmd shell settings get global mobile_data | tee -a "$log"
# No fallback after installation or tests.
apk=android/app/build/outputs/apk/debug/app-debug.apk
test_apk=android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
test -s "$apk"
test -s "$test_apk"
timeout 180 adb -s "$serial" install -r "$apk" | tee -a "$log"
timeout 180 adb -s "$serial" install -r "$test_apk" | tee -a "$log"
runner=dev.osmanjimenez.fusatour.test/androidx.test.runner.AndroidJUnitRunner
run_tests(){
  local label="$1" classes="$2" count="$3"
  local output="$RUNNER_TEMP/fusatour-$label-instrumentation.txt"
  timeout 600 adb -s "$serial" shell am instrument -w -r -e class "$classes" "$runner" | tr -d '\r' | tee "$output" | tee -a "$log"
  grep -Eq "^OK \\($count tests?\\)" "$output"
  grep -q '^INSTRUMENTATION_CODE: -1$' "$output"
  if grep -Eq 'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed' "$output"; then exit 1; fi
}
trap 'adb_cmd logcat -d > "$RUNNER_TEMP/fusatour-logcat.log" 2>&1 || true; cleanup' EXIT
run_tests base 'dev.osmanjimenez.fusatour.PackagedCatalogueTest,com.getcapacitor.FusaTourAssetPackFixtureTest,dev.osmanjimenez.fusatour.FusaMediaWebViewTest' 4
if [[ "${PHOTOLAYRA_OTA_FIXTURE:-false}" == true ]];then
  run_tests ota dev.osmanjimenez.fusatour.ota.FusaTourOtaIntegrationTest 1
fi
echo "Actual local media, native WebView and mandatory instrumentation passed on API $api (OTA: ${PHOTOLAYRA_OTA_FIXTURE:-false})." | tee -a "$log"
echo "status=passed" >> "$GITHUB_OUTPUT"
echo "api=$api" >> "$GITHUB_OUTPUT"
