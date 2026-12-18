#!/usr/bin/env bash
# One-time setup after cloning: fetch Open Liveries (a git submodule pinned to a known commit) and apply our two
# small local changes from patches/open-liveries.patch. Safe to run again.
set -euo pipefail
cd "$(dirname "$0")/.."
git submodule update --init vendor/open-liveries
cd vendor/open-liveries
if git apply --reverse --check ../../patches/open-liveries.patch 2>/dev/null; then
  echo "Open Liveries: patches already applied"
else
  git apply --whitespace=nowarn ../../patches/open-liveries.patch
  echo "Open Liveries: patches applied"
fi
