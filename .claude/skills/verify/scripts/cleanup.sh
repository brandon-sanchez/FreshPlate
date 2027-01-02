#!/usr/bin/env bash
# Stop only what launch.sh started. Reused servers and a simulator or emulator
# that was already running are left running. Evidence in .verify/runs/ is
# never deleted.
set -uo pipefail
source "$(dirname "$0")/env.sh"

if [ -f "$STATE_DIR/record.pid" ]; then
  pid=$(cat "$STATE_DIR/record.pid")
  if kill -0 "$pid" 2>/dev/null; then
    clips=$(run_dir 2>/dev/null) || clips=$RUNS_DIR
    mkdir -p "$clips"
    record_stop "$pid" "$clips/$(cat "$STATE_DIR/record.name" 2>/dev/null || echo abandoned).mp4"
    kill -0 "$pid" 2>/dev/null || echo "recording: stopped pid $pid"
  fi
  rm -f "$STATE_DIR/record.pid" "$STATE_DIR/record.name"
fi

for label in metro api; do
  pidfile="$STATE_DIR/$label.pid"
  [ -f "$pidfile" ] || continue
  pid=$(cat "$pidfile")
  case $label in
    api) expected="$REPO_ROOT/backend" ;;
    metro) expected="$REPO_ROOT/mobile" ;;
  esac
  # A server that exited on its own leaves its PID file behind, and the OS can
  # hand that PID to an unrelated process. Only signal a PID that still runs
  # from this checkout's server directory.
  if kill -0 "$pid" 2>/dev/null && [[ "$(pid_cwd "$pid")" != "$expected"* ]]; then
    echo "$label: pid $pid is no longer this checkout's server; dropping its stale PID file"
    rm -f "$pidfile" "$STATE_DIR/$label.log"
    continue
  fi
  # spawn.py made the PID a process-group leader; signal the whole group so
  # uvicorn's reloader child and Metro's workers exit too.
  if kill -0 "$pid" 2>/dev/null; then
    kill -TERM -- "-$pid" 2>/dev/null
    for _ in $(seq 1 10); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
    kill -0 "$pid" 2>/dev/null && kill -KILL -- "-$pid" 2>/dev/null
    echo "$label: stopped pid $pid"
  fi
  rm -f "$pidfile" "$STATE_DIR/$label.log"
done

device_stop
rm -f "$STATE_DIR/platform"

release_lock

if run=$(readlink "$CURRENT_RUN" 2>/dev/null); then
  echo "evidence kept in $run"
  ls "$run"
fi
