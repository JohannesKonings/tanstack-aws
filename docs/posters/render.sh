#!/usr/bin/env bash
# Render a 1360×1456 CSS-px poster to PNG at 1.8× (2448×2621).
set -euo pipefail
cd "$(dirname "$0")"
python3 build-runtime.py
python3 build-db.py
for name in tanstack-aws-architecture tanstack-db-architecture; do
  google-chrome --headless --disable-gpu --hide-scrollbars \
    --force-device-scale-factor=1.8 --window-size=1360,1456 \
    --screenshot="$PWD/${name}.png" "file://$PWD/${name}.html"
done
