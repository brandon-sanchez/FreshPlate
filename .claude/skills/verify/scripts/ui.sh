#!/usr/bin/env bash
# Find on-screen elements on the Android emulator by visible text or
# accessibility label, using the UI Automator tree.
# Usage:
#   ui.sh find <text>   print "x y  text | label" for each element whose text or
#                       label contains <text> (case-insensitive), x y = center;
#                       exact matches come first
#   ui.sh tap <text>    tap the center of the first element whose whole text
#                       or label is <text> (case-insensitive)
# Coordinates are screen pixels, the same as shot.sh's PNG pixels.
set -euo pipefail
export VERIFY_PLATFORM=android
source "$(dirname "$0")/env.sh"

mode="${1:-}"
query="${2:?usage: ui.sh find|tap <text>}"
tree=""
for _ in 1 2 3 4 5; do
  # uiautomator returns no tree ("null root node") while the screen is animating.
  if adb_dev shell uiautomator dump /sdcard/verify-ui.xml 2>/dev/null | grep -q "dumped to"; then
    tree=$(adb_dev exec-out cat /sdcard/verify-ui.xml)
    break
  fi
  sleep 1
done
adb_dev shell rm -f /sdcard/verify-ui.xml
if [ -z "$tree" ]; then
  echo "could not read the screen's UI tree; take a shot.sh screenshot to see what is showing" >&2
  exit 1
fi
matches=$(python3 -I -c '
import re, sys
import xml.etree.ElementTree as ET
query, mode = sys.argv[1].lower(), sys.argv[2]
exact, partial = [], []
for node in ET.parse(sys.stdin).iter("node"):
    text, label = node.get("text", ""), node.get("content-desc", "")
    if query in text.lower() or query in label.lower():
        x1, y1, x2, y2 = map(int, re.findall(r"\d+", node.get("bounds")))
        line = f"{(x1 + x2) // 2} {(y1 + y2) // 2}  {text} | {label}"
        is_exact = query in (text.lower(), label.lower())
        (exact if is_exact else partial).append(line)
print("\n".join(exact if mode == "tap" else exact + partial))
' "$query" "$mode" <<<"$tree")

case "$mode" in
  find)
    [ -n "$matches" ] || { echo "no element matches '$query'" >&2; exit 1; }
    echo "$matches"
    ;;
  tap)
    [ -n "$matches" ] || { echo "no element is exactly '$query'; ui.sh find '$query' lists partial matches" >&2; exit 1; }
    read -r x y _ <<<"$(head -1 <<<"$matches")"
    adb_dev shell input tap "$x" "$y"
    echo "tapped $x $y  $(head -1 <<<"$matches" | cut -d' ' -f3-)"
    ;;
  *)
    echo "usage: ui.sh find|tap <text>" >&2
    exit 2
    ;;
esac
