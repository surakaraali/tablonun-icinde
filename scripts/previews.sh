#!/bin/sh
# Dev helper: writes source/<id>/grid.png, a 1600 px preview of each scan with a grid every 5%.
set -e
cd "$(dirname "$0")/.."
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
for dir in source/*/; do
  id=$(basename "$dir")
  [ -f "$dir/scan.jpg" ] || continue
  sips -Z 1600 "$dir/scan.jpg" --out "$dir/small.jpg" >/dev/null
  w=$(sips -g pixelWidth "$dir/small.jpg" | awk '/pixelWidth/ {print $2}')
  h=$(sips -g pixelHeight "$dir/small.jpg" | awk '/pixelHeight/ {print $2}')
  "$CHROME" --headless=new --disable-gpu --hide-scrollbars --allow-file-access-from-files \
    --window-size=$((w + 60)),$((h + 50)) --screenshot="$PWD/$dir/grid.png" \
    "file://$PWD/scripts/grid.html?src=file://$PWD/${dir}small.jpg&w=$w&h=$h" 2>/dev/null
  echo "$id ${w}x${h}"
done
