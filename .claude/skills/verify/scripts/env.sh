# shellcheck shell=bash disable=SC2034
# Shared settings for the verify helpers. Source it; don't execute it.
# Every value can be overridden from the environment before sourcing.

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd -P)"
SKILL_DIR="$REPO_ROOT/.claude/skills/verify"

API_PORT="${API_PORT:-8000}"
METRO_PORT="${METRO_PORT:-8081}"
EXP_URL="exp://127.0.0.1:$METRO_PORT"

# Evidence lives here and survives cleanup. `.verify/` is gitignored.
RUNS_DIR="$REPO_ROOT/.verify/runs"
CURRENT_RUN="$REPO_ROOT/.verify/current"
# Processes and devices this skill started, so cleanup only stops those.
STATE_DIR="$REPO_ROOT/.verify/state"

CHECKS_FAILED=0
note() {
  echo "$*"
  if [ -L "$CURRENT_RUN" ]; then echo "$*" >> "$(readlink "$CURRENT_RUN")/launch.log"; fi
}
ok()   { echo "ok    $*"; }
bad()  { echo "FAIL  $*"; CHECKS_FAILED=1; }
warn() { echo "warn  $*"; }

VERIFY_PLATFORM="${VERIFY_PLATFORM:-$(cat "$STATE_DIR/platform" 2>/dev/null || echo ios)}"
case "$VERIFY_PLATFORM" in
  ios|android) ;;
  *) echo "unknown platform '$VERIFY_PLATFORM' (use ios or android)" >&2; exit 2 ;;
esac
# shellcheck source=platform/ios.sh
source "$SKILL_DIR/scripts/platform/$VERIFY_PLATFORM.sh"
PLATFORM_FUNCTIONS=(device_start device_stop app_cold_open app_open_url device_screenshot
  device_screenshot_hint record_start record_stop doctor_device doctor_session)
for fn in "${PLATFORM_FUNCTIONS[@]}"; do
  if ! declare -F "$fn" >/dev/null; then
    echo "platform/$VERIFY_PLATFORM.sh does not define $fn" >&2
    exit 2
  fi
done
if [ -z "${METRO_BUNDLED_LINE:-}" ]; then
  echo "platform/$VERIFY_PLATFORM.sh does not set METRO_BUNDLED_LINE" >&2
  exit 2
fi

run_dir() {
  if [ ! -L "$CURRENT_RUN" ]; then
    echo "no active run; run launch.sh first" >&2
    return 1
  fi
  readlink "$CURRENT_RUN"
}

port_pid() {
  { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null || true; } | head -1
}

port_pids() {
  { lsof -nP -iTCP:"$1" -sTCP:LISTEN -t 2>/dev/null || true; } | sort -u
}

pid_cwd() {
  { lsof -a -p "$1" -d cwd -Fn 2>/dev/null || true; } | sed -n 's/^n//p'
}

# Every checkout and worktree shares one simulator, one Supabase household and
# fixed ports, so only one verification run may drive the app at a time. The
# lock lives in the git common directory, which all worktrees of the repo see.
LOCK_DIR="$(git -C "$REPO_ROOT" rev-parse --path-format=absolute --git-common-dir)/verify.lock"
LAUNCH_GRACE_SECONDS=300

write_lock_owner() {
  printf '%s\n%s\n%s %s\n' "$REPO_ROOT" "$(date '+%F %T')" "$API_PORT" "$METRO_PORT" > "$LOCK_DIR/owner"
}

lock_holder() {
  sed -n 1p "$LOCK_DIR/owner" 2>/dev/null
}

lock_since() {
  sed -n 2p "$LOCK_DIR/owner" 2>/dev/null
}

lock_ports() {
  sed -n 3p "$LOCK_DIR/owner" 2>/dev/null
}

lock_age_seconds() {
  local stamp
  stamp=$(stat -f %m "$LOCK_DIR/owner" 2>/dev/null || stat -f %m "$LOCK_DIR" 2>/dev/null || date +%s)
  echo $(( $(date +%s) - stamp ))
}

serves_from() { # serves_from <pid> <checkout>
  local cwd
  cwd=$(pid_cwd "$1")
  [ -n "$2" ] || return 1
  case "$cwd" in
    "$2/backend" | "$2/backend/"* | "$2/mobile" | "$2/mobile/"*) return 0 ;;
    *) return 1 ;;
  esac
}

holder_is_serving() {
  local holder ports port pids pid
  holder=$(lock_holder)
  ports=$(lock_ports)
  if [ -n "$ports" ]; then
    pids=$(for port in $ports; do port_pids "$port"; done)
  else
    pids=$({ lsof -nP -iTCP -sTCP:LISTEN -t 2>/dev/null || true; } | sort -u)
  fi
  for pid in $pids; do
    serves_from "$pid" "$holder" && return 0
  done
  return 1
}

lock_is_stale() {
  [ "$(lock_age_seconds)" -gt "$LAUNCH_GRACE_SECONDS" ] && ! holder_is_serving
}

THIS_RUN_TOOK_LOCK=0

acquire_lock() {
  if mkdir "$LOCK_DIR" 2>/dev/null; then
    write_lock_owner
    THIS_RUN_TOOK_LOCK=1
    return 0
  fi
  local holder since
  holder=$(lock_holder)
  since=$(lock_since)
  if [ "$holder" = "$REPO_ROOT" ]; then
    write_lock_owner
    return 0
  fi
  if lock_is_stale; then
    echo "verify lock: taking over a stale lock from $holder (held since $since; nothing is serving the app)" >&2
    write_lock_owner
    THIS_RUN_TOOK_LOCK=1
    return 0
  fi
  echo "verify lock: the simulator is in use by $holder (since $since)." >&2
  echo "Wait and run launch.sh again in a few minutes. Never stop its servers or delete its lock." >&2
  return 1
}

release_lock() {
  if [ "$(lock_holder)" = "$REPO_ROOT" ]; then
    rm -rf "$LOCK_DIR"
    echo "verify lock: released"
  fi
}
