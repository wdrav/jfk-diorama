#!/bin/bash
# One screenshot: scripts/shot.sh name "query" -> shots/name.png (needs scripts/serve.py running)
CH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
perl -e 'alarm shift; exec @ARGV' 100 "$CH" --headless=new --use-angle=swiftshader --enable-unsafe-swiftshader --hide-scrollbars \
  --window-size=1400,850 --virtual-time-budget=20000 --screenshot="$(dirname "$0")/../shots/$1.png" "http://localhost:8765/?$2" >/dev/null 2>&1
echo "shots/$1.png"
