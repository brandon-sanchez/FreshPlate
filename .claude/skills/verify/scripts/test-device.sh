#!/usr/bin/env bash
# Tests that launch.sh, cleanup.sh, ui.sh and the platform scripts act only on
# what they were asked to and on what their own run started, against a
# throwaway git repo and stand-in xcrun and adb. It never touches the
# simulator, the emulator or the real verify.lock.
#
# Usage: .claude/skills/verify/scripts/test-device.sh
# Exits 0 when every case passes, 1 when one fails.
set -uo pipefail
SCRIPTS="$(cd "$(dirname "$0")" && pwd)"

S=$(mktemp -d "${TMPDIR:-/tmp}/verify-device-test.XXXX")
S=$(cd "$S" && pwd -P)
REPO="$S/repo"
HOLDER="$S/other-checkout"
VERIFY="$REPO/.claude/skills/verify/scripts"
STATE="$REPO/.verify/state"
REPO_LOCK="$REPO/.git/verify.lock"
ADB_LOG="$S/adb.log"
XCRUN_LOG="$S/xcrun.log"
mkdir -p "$REPO/.claude/skills/verify" "$S/bin" "$S/android/platform-tools" "$S/home/.expo/android-apk-cache"
cp -R "$SCRIPTS" "$VERIFY"
git -C "$REPO" init -q
touch "$S/home/.expo/android-apk-cache/Expo-Go-54.0.8.apk"
PIDS=()
FAILED=0

export PATH="$S/bin:$PATH" ANDROID_HOME="$S/android" HOME="$S/home"
unset VERIFY_PLATFORM
export VERIFY_UDID=11111111-1111-1111-1111-111111111111 VERIFY_SIMULATOR_APP=0
export VERIFY_AVD=FreshPlate_API_33 VERIFY_EMULATOR_PORT=5584 API_PORT=18120 METRO_PORT=18121
export ADB_LOG XCRUN_LOG

cat > "$S/bin/xcrun" <<'XCRUN'
#!/usr/bin/env bash
echo "$*" >> "$XCRUN_LOG"
XCRUN
cat > "$S/bin/shasum" <<'SHASUM'
#!/usr/bin/env bash
echo "d72ed2cec15bf029c942d1cb70c933976ec83048e00d130bbfa6bad8cf22331a  ${*: -1}"
SHASUM
cat > "$S/android/platform-tools/adb" <<'ADB'
#!/usr/bin/env bash
echo "$*" >> "$ADB_LOG"
[ "$1" = -s ] && shift 2
case "$*" in
  devices) printf 'List of devices attached\nemulator-5584\tdevice\n' ;;
  "emu avd name") printf '%s\nOK\n' "${FAKE_AVD:-FreshPlate_API_33}" ;;
  get-state) echo device ;;
  "reverse --list") [ -n "${FAKE_REVERSE_LIST:-}" ] && echo "$FAKE_REVERSE_LIST" ;;
  "shell getprop sys.boot_completed") echo 1 ;;
  "shell dumpsys package host.exp.exponent") [ -n "${FAKE_EXPO_GO:-}" ] && echo "    versionName=$FAKE_EXPO_GO" ;;
  install*) [ -z "${FAKE_INSTALL_FAILS:-}" ] ;;
  "shell uiautomator dump"*) echo "UI hierchary dumped to: /sdcard/verify-ui.xml" ;;
  "exec-out cat /sdcard/verify-ui.xml") cat "$FAKE_UI_XML" ;;
esac
ADB
chmod +x "$S/bin/xcrun" "$S/bin/shasum" "$S/android/platform-tools/adb"

stop_all() {
  local pid
  for pid in "${PIDS[@]:-}"; do
    [ -n "$pid" ] || continue
    kill -KILL "$pid" 2>/dev/null
    wait "$pid" 2>/dev/null
  done
  PIDS=()
}
trap 'stop_all; rm -rf "$S"' EXIT

expect() { # expect <case> <want> <got>
  if [ "$2" = "$3" ]; then
    echo "ok    $1"
  else
    echo "FAIL  $1: want '$2', got '$3'"
    FAILED=1
  fi
}

fresh() { # fresh [platform]: clears the run state, the lock and the stub logs
  rm -rf "$REPO/.verify" "$REPO_LOCK" "$ADB_LOG" "$XCRUN_LOG"
  mkdir -p "$STATE"
  [ -z "${1:-}" ] || echo "$1" > "$STATE/platform"
}
lock_by() { mkdir -p "$REPO_LOCK"; printf '%s\nnow\n18120 18121\n' "$1" > "$REPO_LOCK/owner"; }
alive() { kill -0 "$1" 2>/dev/null && echo alive || echo stopped; }
logged() { grep -qF -- "$1" "$2" 2>/dev/null && echo yes || echo no; }

# Starts a process named <argv0> that runs until the test kills it, and sets
# BG_PID. ignore-int makes it ignore SIGINT, the way a wedged recorder does.
background() { # background [ignore-int] <argv0>
  set -m
  if [ "$1" = ignore-int ]; then
    (trap '' INT; exec -a "$2" sleep 120) >/dev/null 2>&1 &
  else
    (exec -a "$1" sleep 120) >/dev/null 2>&1 &
  fi
  BG_PID=$!
  set +m
  PIDS+=("$BG_PID")
}

cleanup_within() { # cleanup_within <seconds>: prints finished or hung
  "$VERIFY/cleanup.sh" >/dev/null 2>&1 &
  local runner=$!
  for _ in $(seq 1 $(($1 * 10))); do
    kill -0 "$runner" 2>/dev/null || { wait "$runner"; echo finished; return; }
    sleep 0.1
  done
  kill -KILL "$runner" 2>/dev/null
  wait "$runner" 2>/dev/null
  echo hung
}

android_device_start() { # android_device_start: prints device_start's status
  (
    export VERIFY_PLATFORM=android
    # shellcheck source=env.sh
    source "$VERIFY/env.sh"
    mkdir -p "$S/run"
    device_start "$S/run"
  ) >/dev/null 2>&1
  echo $?
}

fresh ios
lock_by "$REPO"
mkdir -p "$REPO/.verify/runs/r"; ln -s "$REPO/.verify/runs/r" "$REPO/.verify/current"
background ignore-int recorder
echo "$BG_PID" > "$STATE/record.pid"; echo clip > "$STATE/record.name"
expect "iOS cleanup finishes when the recorder ignores SIGINT" finished "$(cleanup_within 20)"
expect "iOS cleanup releases its lock past a wedged recorder" gone "$([ -d "$REPO_LOCK" ] && echo present || echo gone)"
stop_all

fresh ios
background recorder
recorder=$BG_PID
echo "$recorder" > "$STATE/record.pid"; echo clip > "$STATE/record.name"
cleanup_within 20 >/dev/null
expect "iOS cleanup stops the recorder when no run directory is left" stopped "$(alive "$recorder")"
stop_all

fresh android
expect "device_start stops on an Expo Go that isn't 54" 1 "$(FAKE_EXPO_GO=57.0.0 android_device_start)"
expect "device_start never uninstalls Expo Go" no "$(logged uninstall "$ADB_LOG")"

fresh android
expect "device_start fails when adb install fails" 1 "$(FAKE_INSTALL_FAILS=1 android_device_start)"

fresh android
expect "device_start installs Expo Go on an AVD without it" 0 "$(android_device_start)"
expect "device_start installed the cached APK" yes "$(logged "install $HOME/.expo" "$ADB_LOG")"

fresh android
lock_by "$REPO"
FAKE_EXPO_GO=54.0.8 android_device_start >/dev/null
cleanup_within 20 >/dev/null
expect "cleanup removes the Metro forward its launch set" yes "$(logged "-s emulator-5584 reverse --remove tcp:18121" "$ADB_LOG")"
expect "cleanup removes the API forward its launch set" yes "$(logged "reverse --remove tcp:18120" "$ADB_LOG")"

fresh android
lock_by "$REPO"
FAKE_EXPO_GO=54.0.8 FAKE_REVERSE_LIST="emulator-5584 tcp:18121 tcp:18121" android_device_start >/dev/null
cleanup_within 20 >/dev/null
expect "cleanup keeps a Metro forward that existed before the launch" no "$(logged "reverse --remove tcp:18121" "$ADB_LOG")"
expect "cleanup still removes the API forward its launch added" yes "$(logged "reverse --remove tcp:18120" "$ADB_LOG")"

fresh android
lock_by "$REPO"
background "emulator -avd $VERIFY_AVD"
emulator=$BG_PID
echo "$emulator emulator-5586" > "$STATE/emulator.pid"
cleanup_within 40 >/dev/null
expect "cleanup sends emu kill to the emulator its launch booted" yes "$(logged "-s emulator-5586 emu kill" "$ADB_LOG")"
expect "cleanup sends no emu kill to the default emulator" no "$(logged "-s emulator-5584 emu kill" "$ADB_LOG")"
stop_all

fresh
FAKE_AVD=Other_AVD "$VERIFY/launch.sh" refused --platform android >/dev/null 2>&1
cleanup_within 20 >/dev/null
expect "cleanup after a refused Android launch removes no adb forward" no "$(logged "reverse --remove" "$ADB_LOG")"

fresh android
lock_by "$HOLDER"
background "emulator -avd $VERIFY_AVD"
emulator=$BG_PID
echo "$emulator" > "$STATE/emulator.pid"
printf 'emulator-5584 18121\nemulator-5584 18120\n' > "$STATE/adb-reverse"
cleanup_within 40 >/dev/null
expect "cleanup removes no adb forward while another checkout holds the lock" no "$(logged "reverse --remove" "$ADB_LOG")"
expect "cleanup leaves the emulator to the lock's holder" alive "$(alive "$emulator")"
expect "cleanup sends no emu kill while another checkout holds the lock" no "$(logged "emu kill" "$ADB_LOG")"
stop_all

fresh
cat > "$S/ui.xml" <<'XML'
<hierarchy>
  <node text="Delete account" content-desc="" bounds="[0,100][200,200]" />
  <node text="Sign out" content-desc="" bounds="[0,300][200,400]" />
</hierarchy>
XML
export FAKE_UI_XML="$S/ui.xml"
"$VERIFY/ui.sh" tap Delete >/dev/null 2>&1
expect "ui.sh tap refuses a partial match" no "$(logged "input tap" "$ADB_LOG")"
"$VERIFY/ui.sh" tap "delete account" >/dev/null 2>&1
expect "ui.sh tap hits an exact match, ignoring case" yes "$(logged "input tap 100 150" "$ADB_LOG")"

fresh
"$VERIFY/launch.sh" --platform=android >/dev/null 2>&1
expect "launch.sh rejects an unknown option" 2 "$?"
expect "launch.sh drives no device on an unknown option" no "$(logged simctl "$XCRUN_LOG")"

exit "$FAILED"
