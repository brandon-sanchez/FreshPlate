#!/usr/bin/env bash
# Start (or reuse) everything a verification run needs, then open FreshPlate
# in Expo Go on the pinned iOS simulator or Android emulator.
#
# Usage: launch.sh [run-name] [--platform ios|android]
# The platform defaults to $VERIFY_PLATFORM, then ios.
# Prints the run directory. Evidence for this run goes there.
set -euo pipefail

name=run
while [ $# -gt 0 ]; do
  case $1 in
    --platform) export VERIFY_PLATFORM="${2:?--platform needs ios or android}"; shift 2 ;;
    -*) echo "unknown option '$1'; usage: launch.sh [run-name] [--platform ios|android]" >&2; exit 2 ;;
    *) name=$1; shift ;;
  esac
done
export VERIFY_PLATFORM="${VERIFY_PLATFORM:-ios}"
source "$(dirname "$0")/env.sh"

release_on_failure() {
  local status=$?
  trap '' INT TERM
  if [ "$status" -ne 0 ] && [ "$THIS_RUN_TOOK_LOCK" -eq 1 ]; then
    release_lock >&2
  fi
}
taking_lock=1
interrupted_status=0
exit_when_lock_is_settled() {
  if [ "$taking_lock" -eq 1 ]; then interrupted_status=$1; else exit "$1"; fi
}
trap release_on_failure EXIT
trap 'exit_when_lock_is_settled 143' TERM
# bash 3.2 reports status 0 to the EXIT trap when SIGINT lands in a command substitution.
trap 'exit_when_lock_is_settled 130' INT

# Ctrl-C signals the whole process group. The lock check's own commands must
# survive it, because a killed lsof reads as "nobody is using this lock".
lock_result=$(
  trap '' INT TERM
  acquire_lock || exit 0
  if [ "$THIS_RUN_TOOK_LOCK" -eq 1 ]; then echo taken; else echo already-ours; fi
) || true
if [ "$lock_result" = taken ]; then THIS_RUN_TOOK_LOCK=1; fi
taking_lock=0
if [ "$interrupted_status" -ne 0 ]; then exit "$interrupted_status"; fi
if [ -z "$lock_result" ]; then exit 3; fi

active=$(cat "$STATE_DIR/platform" 2>/dev/null || true)
if [ -n "$active" ] && [ "$active" != "$VERIFY_PLATFORM" ]; then
  echo "this checkout still has an active $active run; run cleanup.sh first" >&2
  exit 1
fi

run="$RUNS_DIR/$(date +%Y%m%d-%H%M%S)-$name"
mkdir -p "$run" "$STATE_DIR"
ln -sfn "$run" "$CURRENT_RUN"

echo "$VERIFY_PLATFORM" > "$STATE_DIR/platform"
device_start "$run"

# start_or_reuse <label> <port> <cwd> <ready-check> <command...>
# A process already on the port is reused only if it runs from this repo,
# so a stranger's server on 8000/8081 is never driven or killed.
start_or_reuse() {
  local label=$1 port=$2 cwd=$3 ready=$4; shift 4
  local pid; pid=$(port_pid "$port")
  if [ -n "$pid" ]; then
    local owner; owner=$(pid_cwd "$pid")
    if [[ "$owner" != "$cwd"* ]]; then
      note "$label: port $port is held by pid $pid running from '$owner', not $cwd. Stop it or override its port in env.sh."
      exit 1
    fi
    if [ -e "$STATE_DIR/$label.log" ]; then
      note "$label: reused pid $pid on :$port, started by an earlier verify run; log $(readlink "$STATE_DIR/$label.log")"
    else
      note "$label: reused pid $pid on :$port (its logs are in the terminal that started it, not $run)"
    fi
  else
    pid=$(python3 -I "$SKILL_DIR/scripts/spawn.py" "$run/$label.log" "$cwd" "$@")
    echo "$pid" > "$STATE_DIR/$label.pid"
    ln -sfn "$run/$label.log" "$STATE_DIR/$label.log"
    note "$label: started pid $pid on :$port, log $run/$label.log"
  fi
  for _ in $(seq 1 90); do
    if eval "$ready"; then return 0; fi
    sleep 1
  done
  note "$label: not ready after 90s; last lines of its log:"
  tail -n 15 "$run/$label.log" 2>/dev/null | tee -a "$run/launch.log"
  exit 1
}

start_or_reuse api "$API_PORT" "$REPO_ROOT/backend" \
  "curl -sf http://127.0.0.1:$API_PORT/health >/dev/null" \
  "$REPO_ROOT/backend/venv/bin/uvicorn" app.main:app --host 0.0.0.0 --port "$API_PORT" --reload --reload-dir app

start_or_reuse metro "$METRO_PORT" "$REPO_ROOT/mobile" \
  "curl -sf http://127.0.0.1:$METRO_PORT/status | grep -q packager-status:running" \
  npx expo start --port "$METRO_PORT"

metro_log="$STATE_DIR/metro.log"

metro_started_here() {
  [ -f "$STATE_DIR/metro.pid" ] && [ -e "$metro_log" ]
}

wait_for_bundle_after_line() {
  for _ in $(seq 1 180); do
    if tail -n +"$(($1 + 1))" "$metro_log" | grep -q "$METRO_BUNDLED_LINE"; then return; fi
    sleep 1
  done
  note "metro: no finished bundle after 180s; the screenshot may show a loading screen"
}

lines_before_open=0
if metro_started_here; then lines_before_open=$(wc -l < "$metro_log"); fi
app_cold_open
note "app: opened $EXP_URL"
if metro_started_here; then
  wait_for_bundle_after_line "$lines_before_open"
else
  sleep 20
fi
sleep 4
device_screenshot "$run/00-launch.png"
note "ready: screenshot $run/00-launch.png (check it shows the tab bar, not the login screen)"
echo "$run"
