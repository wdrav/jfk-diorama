#!/bin/bash
# scripts/probe.sh "query" -> per-frame PROBE lines while the camera orbits (flash finder)
# Renders with the GPU (ANGLE=metal, ~3 s a shot); ANGLE=swiftshader forces software rendering (~20 s, any machine).
CH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
perl -e 'alarm shift; exec @ARGV' 150 "$CH" --headless=new --use-angle=${ANGLE:-metal} --enable-unsafe-swiftshader --hide-scrollbars \
  --window-size=700,450 --virtual-time-budget=30000 --dump-dom "http://localhost:8765/?probe&$1" 2>/dev/null \
  | grep -o '<title>[^<]*' | sed 's/<title>//' | tr '|' '\n'
