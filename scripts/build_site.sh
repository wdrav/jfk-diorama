#!/bin/bash
# Build the deployable site into dist/ (served by Cloudflare Workers Static Assets, see wrangler.jsonc) and the
# small data file the Worker needs. Run from anywhere: scripts/build_site.sh
#   - demo/ is copied as is, except demo/ol (a symlink to vendor/open-liveries), which is replaced by just the parts
#     the page loads at runtime, plus Open Liveries' licence files;
#   - worker/stands.json: every point on an OSM stand line, for the Worker's parked-plane memory (from jfk_airport.json).
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist && mkdir -p dist
rsync -a --exclude ol --exclude '.DS_Store' --exclude '*.spec.md' demo/ dist/

OL=vendor/open-liveries
mkdir -p dist/ol/examples/svg-viewer
cp "$OL"/index.json "$OL"/LICENSE "$OL"/LICENSE-DATA dist/ol/
rsync -a "$OL"/liveries "$OL"/shapes dist/ol/
mkdir -p dist/ol/renderer && rsync -a "$OL"/renderer/dist dist/ol/renderer/
rsync -a "$OL"/examples/svg-viewer/js dist/ol/examples/svg-viewer/

cat > dist/_headers <<'EOF'
/data/*
  Cache-Control: public, max-age=3600
/ol/*
  Cache-Control: public, max-age=86400
/*.js
  Cache-Control: public, max-age=300
/
  Cache-Control: public, max-age=300
EOF

python3 - <<'EOF'
import json
feats = json.load(open("demo/data/jfk_airport.json"))["features"]
pts = [[round(x), round(z)] for f in feats if f["k"] == "parking_position" for x, z in f["p"]]
json.dump(pts, open("worker/stands.json", "w"), separators=(",", ":"))
print(f"worker/stands.json: {len(pts)} stand points")
EOF
echo "dist/: $(find dist -type f | wc -l | tr -d ' ') files, $(du -sh dist | cut -f1)"
