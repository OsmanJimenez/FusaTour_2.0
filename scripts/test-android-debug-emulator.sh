#!/usr/bin/env bash
# Read-only CI job: exercise the existing native packaged-catalogue test.
# Never connect to a personal device; never upload credentials or production data.
set -euo pipefail
log="$RUNNER_TEMP/fusatour-runtime.log"
touch "$log"
unavailable() {
  echo "Android runtime test unavailable: $1 (APK compilation is not device validation)." | tee -a "$log"
  echo "status=unavailable" >> "$GITHUB_OUTPUT"
  echo "reason=$1" >> "$GITHUB_OUTPUT"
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

# No infrastructure fallback beyond this point: an install, test or launch
# failure is an actual release gate failure, not an unavailable runtime.
apk=android/app/build/outputs/apk/debug/app-debug.apk
test_apk=android/app/build/outputs/apk/androidTest/debug/app-debug-androidTest.apk
test -s "$apk"
test -s "$test_apk"
timeout 120 adb -s "$serial" install -r "$apk" | tee -a "$log"
timeout 120 adb -s "$serial" install -r "$test_apk" | tee -a "$log"
instrument="$RUNNER_TEMP/fusatour-instrumentation.txt"
timeout 180 adb -s "$serial" shell am instrument -w -r \
  dev.osmanjimenez.fusatour.test/androidx.test.runner.AndroidJUnitRunner | tr -d '\r' | tee "$instrument" | tee -a "$log"
grep -Eq '^OK \(1 test\)' "$instrument"
grep -q '^INSTRUMENTATION_CODE: -1$' "$instrument"
if grep -Eq 'FAILURES!!!|INSTRUMENTATION_FAILED|Process crashed' "$instrument"; then exit 1; fi
# Confirm a launch can be accepted by Android; this is NOT UI/gesture verification.
launch="$RUNNER_TEMP/fusatour-launch.txt"
timeout 90 adb -s "$serial" shell am start -W -n dev.osmanjimenez.fusatour/.MainActivity | tr -d '\r' | tee "$launch" | tee -a "$log"
grep -q '^Status: ok' "$launch"
echo "Instrumented PackagedCatalogueTest passed on API $api; MainActivity launch accepted." | tee -a "$log"
echo "status=passed" >> "$GITHUB_OUTPUT"
echo "api=$api" >> "$GITHUB_OUTPUT"
