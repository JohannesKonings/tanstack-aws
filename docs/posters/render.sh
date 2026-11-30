#!/usr/bin/env bash
# Render a 1360×1456 CSS-px poster to PNG at 1.8× (2448×2621).
set -euo pipefail
cd "$(dirname "$0")"
vpx ./build-runtime.ts
vpx ./build-webapp-admin.ts
vpx ./build-db.ts
for name in tanstack-webapp-architecture tanstack-webapp-admin-architecture tanstack-db-architecture; do
  google-chrome --headless --disable-gpu --hide-scrollbars \
    --force-device-scale-factor=1.8 --window-size=1360,1456 \
    --screenshot="$PWD/${name}.png" "file://$PWD/${name}.html"
done
