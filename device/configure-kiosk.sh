#!/bin/bash
# Install compositor cursor assets and Chromium's managed kiosk policies.
set -euo pipefail
APP_ROOT=${1:-/opt/halo}
install -d /etc/chromium/policies/managed /usr/share/icons/halo/cursors
install -m 0644 "$APP_ROOT/device/chromium-policies.json" /etc/chromium/policies/managed/halo.json
install -m 0644 "$APP_ROOT/assets/blank-cursor" /usr/share/icons/halo/cursors/left_ptr
for name in default pointer hand hand1 hand2 text xterm crosshair watch wait progress move not-allowed grabbing grab ew-resize ns-resize; do
  ln -sfn left_ptr "/usr/share/icons/halo/cursors/$name"
done
