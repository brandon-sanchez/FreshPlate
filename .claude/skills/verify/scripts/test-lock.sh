#!/usr/bin/env bash
# Tests the simulator lock in env.sh and launch.sh against a throwaway git
# repo, a scratch lock directory and stand-in servers on spare ports. It never
# touches the real verify.lock, the simulator or the app's servers.
#
# Usage: .claude/skills/verify/scripts/test-lock.sh
# Exits 0 when every case passes, 1 when one fails, 2 when a port it needs is busy.
set -uo pipefail
SCRIPTS="$(cd "$(dirname "$0")" && pwd)"
PORTS=(18120 18121 18122 18123 18190 18191)
for port in "${PORTS[@]}"; do
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN -t >/dev/null 2>&1; then
    echo "port $port is busy; free it and rerun" >&2
    exit 2
  fi
done

S=$(mktemp -d "${TMPDIR:-/tmp}/verify-lock-test.XXXX")
S=$(cd "$S" && pwd -P)
A="$S/checkout-a"; B="$S/checkout-b"; STRANGER="$S/stranger"
mkdir -p "$A/backend" "$A/mobile" "$B/backend" "$STRANGER"
PIDS=()
FAILED=0
export VERIFY_PLATFORM=ios VERIFY_SIMULATOR_APP=0 ANDROID_HOME="$S/no-android-sdk"

# shellcheck source=env.sh
source "$SCRIPTS/env.sh"
LOCK_DIR="$S/verify.lock"

serve() { # serve <port> <cwd> [bind-address]
  local before
  before=$(lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | wc -l)
  (cd "$2" && exec python3 -I -m http.server "$1" --bind "${3:-127.0.0.1}" >/dev/null 2>&1) &
  PIDS+=($!)
  for _ in $(seq 1 50); do
    [ "$(lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null | wc -l)" -gt "$before" ] && return
    sleep 0.1
  done
  echo "server on $1 did not start" >&2
  exit 1
}
stop_all() {
  local pid
  for pid in "${PIDS[@]:-}"; do
    [ -n "$pid" ] || continue
    kill "$pid" 2>/dev/null
    wait "$pid" 2>/dev/null
  done
  PIDS=()
}
trap 'stop_all; rm -rf "$S"' EXIT

as_a() { REPO_ROOT="$A"; API_PORT=18120; METRO_PORT=18121; }
as_b() { REPO_ROOT="$B"; API_PORT=18190; METRO_PORT=18191; }
age_lock() { touch -t "$(date -v-10M +%Y%m%d%H%M.%S)" "$LOCK_DIR/owner"; }
old_format_owner() { mkdir "$LOCK_DIR"; printf '%s\n%s\n' "$A" "2026-12-15 00:00:00" > "$LOCK_DIR/owner"; }
reset() { stop_all; rm -rf "$LOCK_DIR"; }
b_tries() { as_b; if acquire_lock 2>/dev/null; then echo takes; else echo waits; fi; }

expect() { # expect <case> <want> <got>
  if [ "$2" = "$3" ]; then
    echo "ok    $1"
  else
    echo "FAIL  $1: want '$2', got '$3'"
    FAILED=1
  fi
}

as_a; acquire_lock
expect "owner file records the holder's ports" "18120 18121" "$(lock_ports)"

serve 18120 "$A/backend"; serve 18121 "$A/mobile"; age_lock
expect "B waits while A's servers are live" waits "$(b_tries)"

reset; as_a; acquire_lock; serve 18121 "$A/mobile"; age_lock
expect "B waits while only A's Metro is live" waits "$(b_tries)"

reset; as_a; acquire_lock; age_lock
expect "B takes the lock once A's servers stop" takes "$(b_tries)"

reset; as_a; acquire_lock
expect "B waits while the lock is inside the launch grace period" waits "$(b_tries)"

reset; old_format_owner; serve 18122 "$A/backend"; age_lock
expect "B waits on an owner with no ports line while A serves from backend/" waits "$(b_tries)"

reset; old_format_owner; age_lock
expect "B takes an owner with no ports line once A's servers stop" takes "$(b_tries)"

reset; old_format_owner; serve 18122 "$A"; age_lock
expect "B takes an owner with no ports line when A's only listener runs from its root" takes "$(b_tries)"

reset; old_format_owner; mkdir -p "$A/.claude/worktrees/w/backend"; serve 18122 "$A/.claude/worktrees/w/backend"; age_lock
expect "B takes an owner with no ports line when only a worktree inside A listens" takes "$(b_tries)"

reset; as_a; acquire_lock; serve 18120 "$STRANGER"; serve 18121 "$STRANGER"; age_lock
expect "B takes the lock when only another checkout's servers hold A's ports" takes "$(b_tries)"

reset; as_a; acquire_lock; API_PORT=18122; METRO_PORT=18123; acquire_lock
expect "A's relaunch on new ports rewrites the ports line" "18122 18123" "$(lock_ports)"
serve 18122 "$A/backend"; serve 18123 "$A/mobile"; age_lock
expect "B waits while A's relaunched servers are live" waits "$(b_tries)"

reset; as_a; acquire_lock; age_lock
serve 18120 "$STRANGER" 127.0.0.1; serve 18120 "$A/backend" 0.0.0.0
expect "B waits while A serves a port that a stranger also binds on 127.0.0.1" waits "$(b_tries)"

reset; as_a; acquire_lock; as_b; release_lock >/dev/null
expect "release by a non-holder keeps the lock" "$A" "$(lock_holder)"
as_a; release_lock >/dev/null
expect "release by the holder removes the lock" gone "$([ -d "$LOCK_DIR" ] && echo present || echo gone)"

reset; mkdir "$LOCK_DIR"; touch -t "$(date -v-60M +%Y%m%d%H%M.%S)" "$LOCK_DIR"
expect "B takes an aged lock with no owner file" takes "$(b_tries)"

FAKE_UDID=11111111-1111-1111-1111-111111111111
UDID_THAT_FAILS_BEFORE_BOOT=00000000-0000-0000-0000-000000000000
REPO="$S/repo"
mkdir -p "$REPO/.claude/skills/verify" "$REPO/backend" "$REPO/mobile" "$S/bin"
cp -R "$SCRIPTS" "$REPO/.claude/skills/verify/scripts"
git -C "$REPO" init -q
echo ok > "$REPO/backend/health"
echo packager-status:running > "$REPO/mobile/status"
REPO_LOCK="$REPO/.git/verify.lock"
cat > "$S/bin/xcrun" <<XCRUN
#!/usr/bin/env bash
echo "\$*" >> "$S/xcrun.log"
case "\$*" in
  "simctl list devices") sleep "\${FAKE_LIST_SECONDS:-0}"; echo "    Fake ($FAKE_UDID) (Booted)" ;;
  *bootstatus*) sleep "\${FAKE_BOOT_SECONDS:-0}" ;;
  *openurl*) exit 1 ;;
esac
XCRUN
cat > "$S/bin/lsof" <<LSOF
#!/usr/bin/env bash
if [ "\${FAKE_LSOF_SECONDS:-0}" != 0 ]; then echo lsof >> "$S/xcrun.log"; fi
sleep "\${FAKE_LSOF_SECONDS:-0}"
exec "$(command -v lsof)" "\$@"
LSOF
chmod +x "$S/bin/xcrun" "$S/bin/lsof"
launch_status() { # launch_status [udid]
  PATH="$S/bin:$PATH" VERIFY_UDID=${1:-$UDID_THAT_FAILS_BEFORE_BOOT} API_PORT=18120 METRO_PORT=18121 \
    "$REPO/.claude/skills/verify/scripts/launch.sh" lock-test >/dev/null 2>&1
  echo $?
}

status=$(launch_status)
expect "launch.sh drives the stand-in simulator whatever platform the caller exported" ios \
  "$([ -s "$S/xcrun.log" ] && echo ios || echo other)"
expect "a failed launch.sh exits non-zero" nonzero "$([ "$status" -ne 0 ] && echo nonzero || echo zero)"
expect "a failed launch.sh releases its lock" gone "$([ -d "$REPO_LOCK" ] && echo present || echo gone)"

mkdir "$REPO_LOCK"; printf '%s\n%s\n%s\n' "$B" "now" "18190 18191" > "$REPO_LOCK/owner"
expect "launch.sh exits 3 while another checkout holds the lock" 3 "$(launch_status)"
expect "launch.sh leaves another checkout's lock in place" "$B" "$(sed -n 1p "$REPO_LOCK/owner")"

rm -rf "$REPO_LOCK"; mkdir "$REPO_LOCK"; printf '%s\n%s\n%s\n' "$REPO" "now" "18120 18121" > "$REPO_LOCK/owner"
serve 18120 "$REPO/backend"; serve 18121 "$REPO/mobile"
launch_status "$FAKE_UDID" >/dev/null
expect "a failed relaunch keeps the lock its own live run holds" present "$([ -d "$REPO_LOCK" ] && echo present || echo gone)"
stop_all

start_launch() {
  : > "$S/xcrun.log"
  PATH="$S/bin:$PATH" VERIFY_UDID=$FAKE_UDID API_PORT=18120 METRO_PORT=18121 \
    "$REPO/.claude/skills/verify/scripts/launch.sh" lock-test >/dev/null 2>&1 &
  launcher=$!
}
signal_launch() {
  kill -"$1" -- -"$launcher"
  for _ in $(seq 1 250); do kill -0 "$launcher" 2>/dev/null || break; sleep 0.02; done
  kill -KILL -- -"$launcher" 2>/dev/null
  wait "$launcher" 2>/dev/null
}
lock_state() { [ -d "$REPO_LOCK" ] && echo present || echo gone; }

set -m
export FAKE_LIST_SECONDS FAKE_BOOT_SECONDS
for signal in TERM INT; do
  for step in "list devices" bootstatus; do
    FAKE_LIST_SECONDS=0; FAKE_BOOT_SECONDS=30
    [ "$step" = bootstatus ] || FAKE_LIST_SECONDS=30
    rm -rf "$REPO_LOCK"; start_launch
    for _ in $(seq 1 50); do grep -q "$step" "$S/xcrun.log" && break; sleep 0.1; done
    signal_launch "$signal"
    expect "launch.sh releases its lock on SIG$signal during simctl $step" gone "$(lock_state)"
  done

  FAKE_LIST_SECONDS=30
  left_behind=0
  for _ in $(seq 1 30); do
    rm -rf "$REPO_LOCK"; start_launch
    until [ -d "$REPO_LOCK" ] || ! kill -0 "$launcher" 2>/dev/null; do :; done
    signal_launch "$signal"
    [ "$(lock_state)" = gone ] || left_behind=$((left_behind + 1))
  done
  expect "launch.sh releases its lock on SIG$signal sent as the lock appears, 30 times" 0 "$left_behind"

  rm -rf "$REPO_LOCK"; mkdir "$REPO_LOCK"; serve 18190 "$B/backend"
  printf '%s\n%s\n%s\n' "$B" "then" "18190 18191" > "$REPO_LOCK/owner"
  touch -t "$(date -v-10M +%Y%m%d%H%M.%S)" "$REPO_LOCK/owner"
  FAKE_LSOF_SECONDS=1 start_launch
  for _ in $(seq 1 50); do grep -q lsof "$S/xcrun.log" && break; sleep 0.1; done
  signal_launch "$signal"
  expect "SIG$signal during the lock check leaves a live checkout's lock in place" "$B" "$(sed -n 1p "$REPO_LOCK/owner" 2>/dev/null)"
  stop_all
done 2>/dev/null
set +m

rm -rf "$LOCK_DIR"; ln -s "$REPO" "$S/repo-link"
(
  # shellcheck source=env.sh
  source "$S/repo-link/.claude/skills/verify/scripts/env.sh"
  LOCK_DIR="$S/verify.lock"; API_PORT=18120; METRO_PORT=18121
  acquire_lock
)
serve 18120 "$REPO/backend"; age_lock
expect "B waits while a holder reached through a symlink is live" waits "$(b_tries)"
stop_all

exit "$FAILED"
