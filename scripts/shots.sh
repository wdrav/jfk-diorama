#!/bin/bash
# Screenshot every scene x style with headless Chrome. Needs: python3 -m http.server 8765 in demo/
# Renders with the GPU (ANGLE=metal, ~3 s a shot); ANGLE=swiftshader forces software rendering (~20 s, any machine).
CH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
cd "$(dirname "$0")/../shots"
for sc in ${SCENES:-skyline metro den jfk}; do for st in ${STYLES:-pixel diorama lowpoly night blueprint}; do
  perl -e 'alarm shift; exec @ARGV' 100 "$CH" --headless=new --use-angle=${ANGLE:-metal} --enable-unsafe-swiftshader --hide-scrollbars --window-size=1400,850 \
    --virtual-time-budget=20000 --screenshot="$sc-$st.png" "http://localhost:8765/?scene=$sc&style=$st" >/dev/null 2>&1
  echo "$sc-$st.png"
done; done
