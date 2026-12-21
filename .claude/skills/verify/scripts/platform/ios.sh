# shellcheck shell=bash disable=SC2034
# The simulator that has Expo Go 54 (matches Expo SDK 54) and Brandon's
# signed-in FreshPlate session. Sign-in is Google/Apple OAuth only, so a
# different device starts signed out and cannot be driven past the login screen.
VERIFY_UDID="${VERIFY_UDID:-60ACCFBE-1E1D-4C9B-A88E-497999D8DB5F}"
EXPO_GO_BUNDLE_ID="host.exp.Exponent"
METRO_BUNDLED_LINE="iOS Bundled"

# device_start <run-dir>: boots the pinned simulator, or reuses it if it's
# already booted. iOS keeps no log in the run directory.
device_start() {
  local state
  state=$(xcrun simctl list devices | grep "$VERIFY_UDID" | sed -E 's/.*\((Booted|Shutdown)\).*/\1/')
  if [ "$state" != "Booted" ]; then
    xcrun simctl boot "$VERIFY_UDID"
    echo "$VERIFY_UDID" > "$STATE_DIR/booted-sim"
    note "simulator: booted $VERIFY_UDID"
  else
    note "simulator: reused booted $VERIFY_UDID"
  fi
  xcrun simctl bootstatus "$VERIFY_UDID" -b >/dev/null
  if [ "${VERIFY_SIMULATOR_APP:-0}" = 1 ]; then
    open -a Simulator --args -CurrentDeviceUDID "$VERIFY_UDID"
  fi
}

# Restarts Expo Go on the project so the run starts from a cold JS load.
app_cold_open() {
  xcrun simctl terminate "$VERIFY_UDID" "$EXPO_GO_BUNDLE_ID" 2>/dev/null || true
  app_open_url "$EXP_URL"
}

# Opens the URL $1 in Expo Go.
app_open_url() {
  xcrun simctl openurl "$VERIFY_UDID" "$1"
}

# Writes a PNG to $1. Fails, leaving no file, if the capture fails.
device_screenshot() {
  if ! xcrun simctl io "$VERIFY_UDID" screenshot "$1" >/dev/null 2>&1 || [ ! -s "$1" ]; then
    rm -f "$1"
    return 1
  fi
}

# Prints what to check when device_screenshot fails.
device_screenshot_hint() {
  echo "check the device is still Booted (xcrun simctl list devices | grep $VERIFY_UDID) and rerun launch.sh if not"
}

# Starts recording the screen into the MP4 $1, logging to $2, in the
# background, and prints the recorder's PID once the first frame is written.
record_start() {
  xcrun simctl io "$VERIFY_UDID" recordVideo --codec h264 --force "$1" >"$2" 2>&1 &
  local pid=$!
  for _ in $(seq 1 50); do
    grep -q "Recording started" "$2" 2>/dev/null && break
    sleep 0.1
  done
  echo "$pid"
}

# Stops the recorder with PID $1 so the MP4 $2 is complete and playable.
# Fails, leaving it running, if it hasn't exited 10 seconds after SIGINT.
record_stop() {
  # simctl finalizes the file only on SIGINT; SIGTERM leaves an unplayable mp4.
  kill -INT "$1" 2>/dev/null || true
  for _ in $(seq 1 50); do kill -0 "$1" 2>/dev/null || break; sleep 0.2; done
  if kill -0 "$1" 2>/dev/null; then
    echo "recording: pid $1 still running 10s after SIGINT; left it running" >&2
    return 1
  fi
  [ -s "$2" ]
}

# Shuts down the simulator only if device_start booted it.
device_stop() {
  if [ -f "$STATE_DIR/booted-sim" ]; then
    xcrun simctl shutdown "$(cat "$STATE_DIR/booted-sim")" 2>/dev/null && echo "simulator: shut down"
    rm -f "$STATE_DIR/booted-sim"
  fi
}

# Reports through ok and bad whether the device is up with Expo Go 54.
doctor_device() {
  if xcrun simctl list devices | grep "$VERIFY_UDID" | grep -q Booted; then
    ok "simulator $VERIFY_UDID booted"
  else
    bad "simulator $VERIFY_UDID not booted (run launch.sh)"
  fi
  local expo_go
  expo_go=$(xcrun simctl listapps "$VERIFY_UDID" 2>/dev/null | grep -A12 "\"$EXPO_GO_BUNDLE_ID\"" | sed -n 's/.*CFBundleVersion = "\(.*\)";/\1/p' | head -1)
  case "$expo_go" in
    54.*) ok "Expo Go $expo_go (SDK 54)" ;;
    "")   bad "Expo Go not installed on $VERIFY_UDID" ;;
    *)    bad "Expo Go $expo_go does not match Expo SDK 54" ;;
  esac
}

# Reports whether a signed-in session is stored. Prints only the user id,
# never a token.
doctor_session() {
  local data store session
  data=$(xcrun simctl get_app_container "$VERIFY_UDID" "$EXPO_GO_BUNDLE_ID" data 2>/dev/null)
  store=$(ls -d "$data"/Documents/ExponentExperienceData/@anonymous/mobile-*/RCTAsyncLocalStorage 2>/dev/null | head -1)
  if [ -z "$store" ]; then
    bad "no FreshPlate storage in Expo Go; Brandon must open the app and sign in once"
    return
  fi
  session=$(python3 -I - "$store" <<'EOF'
import hashlib, json, os, sys
store = sys.argv[1]
manifest = json.load(open(os.path.join(store, "manifest.json")))
for key, value in manifest.items():
    if not key.endswith("-auth-token"):
        continue
    if value is None:  # large values live in a file named by the key's md5
        path = os.path.join(store, hashlib.md5(key.encode()).hexdigest())
        value = open(path).read() if os.path.exists(path) else None
    if value:
        session = json.loads(value)
        if session.get("refresh_token"):
            print(session.get("user", {}).get("id", "unknown"))
EOF
)
  if [ -n "$session" ]; then
    ok "stored session for user $session (screenshot still decides: login screen means it was revoked)"
  else
    bad "signed out; Brandon must sign in with Google or Apple on the simulator"
  fi
}
