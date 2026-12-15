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

# shellcheck source=env.sh
source "$SCRIPTS/env.sh"
LOCK_DIR="$S/verify.lock"

serve() { # serve <port> <cwd>
  (cd "$2" && exec python3 -I -m http.server "$1" --bind 127.0.0.1 >/dev/null 2>&1) &
  PIDS+=($!)
  for _ in $(seq 1 50); do [ -n "$(port_pid "$1")" ] && return; sleep 0.1; done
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
expect "B waits on an owner with no ports line while A serves from its root" waits "$(b_tries)"

reset; as_a; acquire_lock; serve 18120 "$STRANGER"; serve 18121 "$STRANGER"; age_lock
expect "B takes the lock when only another checkout's servers hold A's ports" takes "$(b_tries)"

reset; as_a; acquire_lock; API_PORT=18122; METRO_PORT=18123; acquire_lock
expect "A's relaunch on new ports rewrites the ports line" "18122 18123" "$(lock_ports)"
serve 18122 "$A/backend"; serve 18123 "$A/mobile"; age_lock
expect "B waits while A's relaunched servers are live" waits "$(b_tries)"

reset; as_a; acquire_lock; as_b; release_lock >/dev/null
expect "release by a non-holder keeps the lock" "$A" "$(lock_holder)"
as_a; release_lock >/dev/null
expect "release by the holder removes the lock" gone "$([ -d "$LOCK_DIR" ] && echo present || echo gone)"

reset; mkdir "$LOCK_DIR"; touch -t "$(date -v-60M +%Y%m%d%H%M.%S)" "$LOCK_DIR"
expect "B takes an aged lock with no owner file" takes "$(b_tries)"

UDID_THAT_FAILS_BEFORE_BOOT=00000000-0000-0000-0000-000000000000
REPO="$S/repo"
mkdir -p "$REPO/.claude/skills/verify"
cp -R "$SCRIPTS" "$REPO/.claude/skills/verify/scripts"
git -C "$REPO" init -q
REPO_LOCK="$REPO/.git/verify.lock"
launch() { VERIFY_UDID=$UDID_THAT_FAILS_BEFORE_BOOT API_PORT=18120 METRO_PORT=18121 \
  "$REPO/.claude/skills/verify/scripts/launch.sh" lock-test >/dev/null 2>&1; echo $?; }

status=$(launch)
expect "a failed launch.sh exits non-zero" nonzero "$([ "$status" -ne 0 ] && echo nonzero || echo zero)"
expect "a failed launch.sh releases its lock" gone "$([ -d "$REPO_LOCK" ] && echo present || echo gone)"

mkdir "$REPO_LOCK"; printf '%s\n%s\n%s\n' "$B" "now" "18190 18191" > "$REPO_LOCK/owner"
expect "launch.sh exits 3 while another checkout holds the lock" 3 "$(launch)"
expect "launch.sh leaves another checkout's lock in place" "$B" "$(sed -n 1p "$REPO_LOCK/owner")"

exit "$FAILED"
