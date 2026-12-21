# shellcheck shell=bash disable=SC2034
ANDROID_HOME="${ANDROID_HOME:-$HOME/Library/Android/sdk}"
ADB="$ANDROID_HOME/platform-tools/adb"
EMULATOR="$ANDROID_HOME/emulator/emulator"
AVDMANAGER="$ANDROID_HOME/cmdline-tools/latest/bin/avdmanager"

VERIFY_AVD="${VERIFY_AVD:-FreshPlate_API_33}"
VERIFY_AVD_IMAGE="system-images;android-33;google_apis;arm64-v8a"
VERIFY_AVD_DEVICE="pixel_6"
VERIFY_AVD_RAM_MB=4096
# A fixed console port gives a stable serial, away from the default 5554 that
# other projects' emulators take.
VERIFY_EMULATOR_PORT="${VERIFY_EMULATOR_PORT:-5584}"
VERIFY_SERIAL="emulator-$VERIFY_EMULATOR_PORT"

EXPO_GO_PACKAGE="host.exp.exponent"
# The build Expo's versions API (api.expo.dev/v2/versions/latest) lists as
# androidClientUrl for SDK 54. The digest is the one GitHub publishes for it.
EXPO_GO_ANDROID_VERSION="54.0.8"
EXPO_GO_APK="$HOME/.expo/android-apk-cache/Expo-Go-$EXPO_GO_ANDROID_VERSION.apk"
EXPO_GO_APK_URL="https://github.com/expo/expo-go-releases/releases/download/Expo-Go-$EXPO_GO_ANDROID_VERSION/Expo-Go-$EXPO_GO_ANDROID_VERSION.apk"
EXPO_GO_APK_SHA256="d72ed2cec15bf029c942d1cb70c933976ec83048e00d130bbfa6bad8cf22331a"

METRO_BUNDLED_LINE="Android Bundled"
_REVERSE_STATE="$STATE_DIR/adb-reverse"

adb_dev() {
  "$ADB" -s "$VERIFY_SERIAL" "$@"
}

_emulator_avd_name() {
  { "$ADB" -s "$1" emu avd name 2>/dev/null || true; } | head -1 | tr -d '\r'
}

_expo_go_version() {
  { adb_dev shell dumpsys package "$EXPO_GO_PACKAGE" 2>/dev/null || true; } | sed -n 's/.*versionName=//p' | head -1 | tr -d '\r'
}

_avd_create_once() {
  "$EMULATOR" -list-avds 2>/dev/null | grep -qx "$VERIFY_AVD" && return 0
  echo no | "$AVDMANAGER" create avd -n "$VERIFY_AVD" -k "$VERIFY_AVD_IMAGE" -d "$VERIFY_AVD_DEVICE" >/dev/null
  note "emulator: created AVD $VERIFY_AVD ($VERIFY_AVD_IMAGE, $VERIFY_AVD_DEVICE)"
}

_avd_configure() {
  sed -i '' -E -e 's/^hw\.keyboard ?=.*/hw.keyboard=yes/' -e "s/^hw\.ramSize ?=.*/hw.ramSize=$VERIFY_AVD_RAM_MB/" \
    "$HOME/.android/avd/$VERIFY_AVD.avd/config.ini"
}

_expo_go_install_once() {
  local version
  version=$(_expo_go_version)
  case "$version" in
    54.*) note "expo go: $version installed"; return 0 ;;
    ?*)
      note "expo go: $VERIFY_SERIAL has Expo Go $version, not 54.x. Replacing it deletes its data, including the signed-in session; ask before running adb.sh uninstall $EXPO_GO_PACKAGE, then launch again."
      return 1
      ;;
  esac
  if [ ! -f "$EXPO_GO_APK" ]; then
    note "expo go: $EXPO_GO_APK is missing. It is a 177 MB download from $EXPO_GO_APK_URL; ask before fetching it, then save it at that path and launch again."
    return 1
  fi
  if [ "$(shasum -a 256 "$EXPO_GO_APK" | cut -d' ' -f1)" != "$EXPO_GO_APK_SHA256" ]; then
    note "expo go: $EXPO_GO_APK does not match sha256 $EXPO_GO_APK_SHA256; delete it and fetch it again"
    return 1
  fi
  if ! adb_dev install "$EXPO_GO_APK" >/dev/null; then
    note "expo go: adb install $EXPO_GO_APK failed on $VERIFY_SERIAL"
    return 1
  fi
  note "expo go: installed $EXPO_GO_ANDROID_VERSION"
}

# device_start <run-dir>: boots the FreshPlate AVD (creating it on first use),
# logging to <run-dir>/emulator.log, or reuses it if it's already running.
# Installs Expo Go 54 if the AVD has none, and fails without touching it if
# the AVD has another version. Forwards the app's ports and saves each
# forward so device_stop removes only those.
device_start() {
  local run=$1 serial
  for serial in $("$ADB" devices | awk '/^emulator-/ {print $1}'); do
    if [ "$serial" != "$VERIFY_SERIAL" ] && [ "$(_emulator_avd_name "$serial")" = "$VERIFY_AVD" ]; then
      note "emulator: $VERIFY_AVD is already running as $serial. Close it, or set VERIFY_EMULATOR_PORT=${serial#emulator-}."
      return 1
    fi
  done
  if [ "$(adb_dev get-state 2>/dev/null)" = device ]; then
    if [ "$(_emulator_avd_name "$VERIFY_SERIAL")" != "$VERIFY_AVD" ]; then
      note "emulator: $VERIFY_SERIAL is another AVD ($(_emulator_avd_name "$VERIFY_SERIAL")). Set VERIFY_EMULATOR_PORT to a free port."
      return 1
    fi
    note "emulator: reused running $VERIFY_AVD ($VERIFY_SERIAL)"
  else
    _avd_create_once
    _avd_configure
    local window=()
    [ "${VERIFY_EMULATOR_HEADLESS:-0}" = 1 ] && window=(-no-window)
    # -no-snapshot cold-boots every time; the session lives on the data
    # partition, which persists between boots.
    local pid
    pid=$(python3 -I "$SKILL_DIR/scripts/spawn.py" "$run/emulator.log" "$REPO_ROOT" \
      "$EMULATOR" -avd "$VERIFY_AVD" -port "$VERIFY_EMULATOR_PORT" -no-snapshot -no-boot-anim ${window[@]+"${window[@]}"})
    echo "$pid $VERIFY_SERIAL" > "$STATE_DIR/emulator.pid"
    note "emulator: booting $VERIFY_AVD as $VERIFY_SERIAL (pid $pid, log $run/emulator.log)"
  fi
  local booted=""
  for _ in $(seq 1 180); do
    booted=$({ adb_dev shell getprop sys.boot_completed 2>/dev/null || true; } | tr -d '\r')
    [ "$booted" = 1 ] && break
    sleep 1
  done
  if [ "$booted" != 1 ]; then
    note "emulator: not booted after 180s; last lines of its log:"
    tail -n 15 "$run/emulator.log" 2>/dev/null | tee -a "$run/launch.log"
    return 1
  fi
  adb_dev shell wm dismiss-keyguard >/dev/null 2>&1 || true
  _expo_go_install_once || return 1
  # The emulator's 127.0.0.1 is the emulator itself. Reverse forwarding makes
  # exp://127.0.0.1:8081 and a localhost API URL reach this Mac's servers.
  local port existing
  existing=$(adb_dev reverse --list 2>/dev/null || true)
  for port in "$METRO_PORT" "$API_PORT"; do
    if printf '%s\n' "$existing" | grep -qE " tcp:$port tcp:$port\$"; then
      continue
    fi
    adb_dev reverse "tcp:$port" "tcp:$port" >/dev/null
    grep -qx "$VERIFY_SERIAL $port" "$_REVERSE_STATE" 2>/dev/null || echo "$VERIFY_SERIAL $port" >> "$_REVERSE_STATE"
  done
  note "emulator: forwarding :$METRO_PORT and :$API_PORT to this Mac"
}

# Marks Expo Go's developer menu onboarding as done. Until it is, Expo Go opens
# that menu over the project on first open, and its backdrop swallows every
# tap. Expo Go rewrites its preferences on exit, so call this while it's
# stopped. A fresh install has no preferences file yet, so Expo Go is started
# once to write it.
_expo_go_finish_onboarding() {
  local prefs="/data/data/$EXPO_GO_PACKAGE/shared_prefs/host.exp.exponent.SharedPreferences.xml"
  local key='name="is_onboarding_finished"'
  if ! adb_dev shell "su 0 test -f $prefs"; then
    adb_dev shell monkey -p "$EXPO_GO_PACKAGE" -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
    for _ in $(seq 1 30); do
      adb_dev shell "su 0 test -f $prefs" && break
      sleep 1
    done
    adb_dev shell am force-stop "$EXPO_GO_PACKAGE"
  fi
  if adb_dev shell "su 0 grep -q '$key' $prefs"; then
    adb_dev shell "su 0 sed -i 's|$key value=\"false\"|$key value=\"true\"|' $prefs"
  else
    adb_dev shell "su 0 sed -i 's|</map>|    <boolean $key value=\"true\" />\\n</map>|' $prefs"
  fi
}

app_cold_open() {
  adb_dev shell am force-stop "$EXPO_GO_PACKAGE"
  _expo_go_finish_onboarding
  app_open_url "$EXP_URL"
}

app_open_url() {
  adb_dev shell am start -a android.intent.action.VIEW -d "'$1'" "$EXPO_GO_PACKAGE" >/dev/null
}

# Writes a PNG to $1. Fails, leaving no file, if the capture fails.
device_screenshot() {
  if ! adb_dev exec-out screencap -p > "$1" 2>/dev/null || [ ! -s "$1" ]; then
    rm -f "$1"
    return 1
  fi
}

device_screenshot_hint() {
  echo "check the emulator is still online ($ADB devices shows $VERIFY_SERIAL as device) and rerun launch.sh if not"
}

_record_remote_path() {
  echo "/sdcard/verify-$(basename "$1")"
}

# Starts recording the screen into the MP4 $1, logging to $2, in the
# background, and prints the recorder's PID once screenrecord is running.
record_start() {
  local remote
  remote=$(_record_remote_path "$1")
  adb_dev shell "echo \$\$ > '$remote.pid' && exec screenrecord --bit-rate 8000000 '$remote'" >"$2" 2>&1 &
  local pid=$!
  for _ in $(seq 1 50); do
    adb_dev shell "kill -0 \$(cat '$remote.pid' 2>/dev/null) 2>/dev/null" && break
    sleep 0.1
  done
  echo "$pid"
}

# Stops the recorder with PID $1 and copies the finished clip to the MP4 $2.
record_stop() {
  local remote
  remote=$(_record_remote_path "$2")
  adb_dev shell "kill -INT \$(cat '$remote.pid' 2>/dev/null) 2>/dev/null" || true
  for _ in $(seq 1 50); do kill -0 "$1" 2>/dev/null || break; sleep 0.2; done
  adb_dev pull "$remote" "$2" >/dev/null 2>&1
  adb_dev shell rm -f "'$remote'" "'$remote.pid'"
  [ -s "$2" ]
}

_pid_is_emulator() {
  kill -0 "$1" 2>/dev/null && ps -o command= -p "$1" | grep -qF -- "-avd $VERIFY_AVD"
}

# Removes the port forwarding device_start set and shuts down the emulator
# only if device_start booted it. Leaves both alone, and forgets them, while
# another checkout holds the verify lock, since that run may have reused them.
device_stop() {
  if [ -d "$LOCK_DIR" ] && [ "$(lock_holder)" != "$REPO_ROOT" ]; then
    if [ -f "$_REVERSE_STATE" ] || [ -f "$STATE_DIR/emulator.pid" ]; then
      echo "emulator: left as is; another checkout holds the verify lock: $(lock_holder)"
    fi
    rm -f "$_REVERSE_STATE" "$STATE_DIR/emulator.pid"
    return 0
  fi
  local serial port
  if [ -f "$_REVERSE_STATE" ]; then
    while read -r serial port; do
      "$ADB" -s "$serial" reverse --remove "tcp:$port" >/dev/null 2>&1
    done < "$_REVERSE_STATE"
    rm -f "$_REVERSE_STATE"
  fi
  [ -f "$STATE_DIR/emulator.pid" ] || return 0
  local pid booted_serial
  read -r pid booted_serial < "$STATE_DIR/emulator.pid"
  if _pid_is_emulator "$pid"; then
    "$ADB" -s "${booted_serial:-$VERIFY_SERIAL}" emu kill >/dev/null 2>&1
    for _ in $(seq 1 30); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
    kill -0 "$pid" 2>/dev/null && kill -TERM -- "-$pid" 2>/dev/null
    echo "emulator: shut down $VERIFY_AVD"
  fi
  rm -f "$STATE_DIR/emulator.pid"
}

doctor_device() {
  if [ "$(adb_dev get-state 2>/dev/null)" != device ]; then
    bad "emulator $VERIFY_SERIAL not running (run launch.sh --platform android)"
    return
  fi
  local name version reverse
  name=$(_emulator_avd_name "$VERIFY_SERIAL")
  if [ "$name" = "$VERIFY_AVD" ]; then
    ok "emulator $VERIFY_SERIAL runs $VERIFY_AVD"
  else
    bad "emulator $VERIFY_SERIAL runs $name, not $VERIFY_AVD"
  fi
  version=$(_expo_go_version)
  case "$version" in
    54.*) ok "Expo Go $version (SDK 54)" ;;
    "")   bad "Expo Go not installed on $VERIFY_SERIAL" ;;
    *)    bad "Expo Go $version does not match Expo SDK 54" ;;
  esac
  reverse=$(adb_dev reverse --list 2>/dev/null)
  if grep -q "tcp:$METRO_PORT tcp:$METRO_PORT" <<<"$reverse" && grep -q "tcp:$API_PORT tcp:$API_PORT" <<<"$reverse"; then
    ok "emulator forwards :$METRO_PORT and :$API_PORT to this Mac"
  else
    bad "emulator is missing adb reverse for :$METRO_PORT or :$API_PORT (run launch.sh --platform android)"
  fi
}

# Reports whether a signed-in session is stored. Prints only the user id,
# never a token. Expo Go keeps the app's AsyncStorage in a SQLite file
# readable only as root, which this Google APIs image allows.
doctor_session() {
  local db copy session
  db=$(adb_dev shell "su 0 sh -c 'ls /data/data/$EXPO_GO_PACKAGE/databases/RKStorage-scoped-experience-%40anonymous%2Fmobile-*'" 2>/dev/null \
    | tr -d '\r' | grep -v -- '-journal$' | head -1)
  if [ -z "$db" ]; then
    bad "no FreshPlate storage in Expo Go; Brandon must open the app and sign in once"
    return
  fi
  copy=$(mktemp)
  chmod 600 "$copy"
  adb_dev exec-out su 0 cat "$db" > "$copy"
  session=$(python3 -I - "$copy" <<'EOF'
import json, sqlite3, sys
rows = sqlite3.connect(sys.argv[1]).execute(
    "SELECT value FROM catalystLocalStorage WHERE key LIKE '%-auth-token'"
)
for (value,) in rows:
    session = json.loads(value)
    if session.get("refresh_token"):
        print(session.get("user", {}).get("id", "unknown"))
EOF
)
  rm -f "$copy"
  if [ -n "$session" ]; then
    ok "stored session for user $session (screenshot still decides: login screen means it was revoked)"
  else
    bad "signed out; Brandon must sign in with Google on the emulator"
  fi
}
