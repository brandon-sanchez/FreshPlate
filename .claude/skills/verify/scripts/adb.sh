#!/usr/bin/env bash
# Run adb against the pinned FreshPlate emulator, never another device.
# Usage: adb.sh <adb args...>   e.g. adb.sh shell input tap 540 1200
set -euo pipefail
export VERIFY_PLATFORM=android
source "$(dirname "$0")/env.sh"

adb_dev "$@"
