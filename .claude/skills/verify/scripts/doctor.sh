#!/usr/bin/env bash
# Read-only health check: is this FreshPlate instance worth driving?
# Exits non-zero if any check fails. Changes nothing.
# Usage: doctor.sh [--platform ios|android]
# The platform defaults to $VERIFY_PLATFORM, then the active run's, then ios.
set -uo pipefail
if [ "${1:-}" = --platform ]; then
  export VERIFY_PLATFORM="${2:?--platform needs ios or android}"
fi
source "$(dirname "$0")/env.sh"

doctor_device

# Backend: right process, right repo, answering.
pid=$(port_pid "$API_PORT")
if [ -z "$pid" ]; then
  bad "nothing listening on :$API_PORT"
elif [[ "$(pid_cwd "$pid")" != "$REPO_ROOT/backend"* ]]; then
  bad ":$API_PORT is pid $pid from $(pid_cwd "$pid"), not this repo's backend"
elif curl -sf "http://127.0.0.1:$API_PORT/health" | grep -q freshplate-api; then
  ok "API pid $pid healthy on :$API_PORT"
else
  bad "API pid $pid on :$API_PORT is not answering /health"
fi

# Metro
pid=$(port_pid "$METRO_PORT")
if [ -z "$pid" ]; then
  bad "nothing listening on :$METRO_PORT"
elif [[ "$(pid_cwd "$pid")" != "$REPO_ROOT/mobile"* ]]; then
  bad ":$METRO_PORT is pid $pid from $(pid_cwd "$pid"), not this repo's mobile app"
elif curl -sf "http://127.0.0.1:$METRO_PORT/status" | grep -q packager-status:running; then
  ok "Metro pid $pid running on :$METRO_PORT"
else
  bad "Metro pid $pid on :$METRO_PORT is not answering /status"
fi

api_url=$(sed -n 's/^EXPO_PUBLIC_API_URL=//p' "$REPO_ROOT/mobile/.env" 2>/dev/null | tr -d "\"' ")
api_host=$(echo "$api_url" | sed -E 's#^[a-zA-Z]+://([^:/]+).*#\1#')
if [ -z "$api_url" ]; then
  bad "EXPO_PUBLIC_API_URL missing from mobile/.env"
elif [ "$api_host" = localhost ] || [ "$api_host" = 127.0.0.1 ]; then
  ok "app API URL $api_url"
elif ifconfig | grep -q "inet $api_host "; then
  ok "app API URL $api_url matches this Mac's address"
elif [[ "$api_url" == https://* ]]; then
  ok "app uses the hosted API at $api_url, so changes to this checkout's backend don't show in the app"
else
  bad "app API URL $api_url is not an address of this Mac; fix mobile/.env and restart Metro"
fi
if curl -sf "$api_url/health" >/dev/null 2>&1; then
  ok "API reachable at $api_url"
else
  bad "API not reachable at $api_url"
fi

# Supabase. Free-tier projects pause after about a week without traffic; a
# paused project's hostname stops resolving and the app hangs on loaders.
sb_url=$(sed -n 's/^EXPO_PUBLIC_SUPABASE_URL=//p' "$REPO_ROOT/mobile/.env" 2>/dev/null)
sb_code=$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$sb_url/auth/v1/health")
if [ "$sb_code" = 000 ]; then
  bad "Supabase $sb_url unreachable; the project is probably paused (supabase projects list -o json shows INACTIVE). Brandon restores it from the dashboard."
elif [ "$sb_code" -ge 500 ]; then
  # 4xx is expected here because the request sends no apikey; 5xx means the
  # project answered but its Auth service is unhealthy.
  bad "Supabase $sb_url answered HTTP $sb_code; its Auth service is unhealthy"
else
  ok "Supabase reachable (HTTP $sb_code)"
fi

doctor_session

holder=$(lock_holder)
if [ -z "$holder" ]; then
  warn "verify lock is free (run launch.sh to take it)"
elif [ "$holder" = "$REPO_ROOT" ]; then
  ok "verify lock held by this checkout"
else
  bad "verify lock held by $holder; another session is driving the app"
fi

if run=$(readlink "$CURRENT_RUN" 2>/dev/null); then
  ok "evidence dir $run"
else
  warn "no active run dir"
fi
exit $CHECKS_FAILED
