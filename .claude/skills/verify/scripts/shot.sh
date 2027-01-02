#!/usr/bin/env bash
# Save a device screenshot into the active run directory.
# Usage: shot.sh <name>   ->  <run>/<NN>-<name>.png (NN keeps them in order)
set -euo pipefail
source "$(dirname "$0")/env.sh"

run=$(run_dir)
n=$(find "$run" -maxdepth 1 -name '*.png' | wc -l | tr -d ' ')
file="$run/$(printf '%02d' "$n")-${1:?usage: shot.sh <name>}.png"
if ! device_screenshot "$file"; then
  echo "screenshot failed; $(device_screenshot_hint)" >&2
  exit 1
fi
echo "$file"
