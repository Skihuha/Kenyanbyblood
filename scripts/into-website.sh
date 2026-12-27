#!/usr/bin/env bash
# Puts this system in system/ of a clone of the website's repository. It changes one word outside that folder. Safe to repeat.
# Use: bash scripts/into-website.sh /path/to/website-clone
set -euo pipefail
from=$(cd "$(dirname "$0")/.." && pwd); to=$(cd "$1" && pwd)
[ -f "$to/next.config.js" ] && [ -f "$to/tsconfig.json" ] || { echo "$to is not the website"; exit 1; }
[ -z "$(git -C "$to" status --porcelain)" ] || { echo "$to has unsaved changes"; exit 1; }
rm -rf "$to/system"; mkdir -p "$to/system" "$to/.github/workflows"; git -C "$from" archive HEAD | tar x -C "$to/system"
rm -rf "$to/system/.github" "$to/system/scripts/into-website.sh" "$to/system/scripts/into-website.py"
python3 "$from/scripts/into-website.py" "$from" "$to"
