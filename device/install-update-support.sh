#!/bin/bash
# Refresh app-owned service files without changing settings, photos or cache.
set -euo pipefail
[[ $(uname -s) == Linux && $(id -u) == 0 ]] || exit 2
APP=/opt/halo
install -d /usr/local/lib/halo-update /etc/halo/labwc
install -m 0644 "$APP/device/update-core.mjs" "$APP/device/recover-update.mjs" /usr/local/lib/halo-update/
cp "$APP"/device/halo*.service "$APP"/device/halo*.timer /etc/systemd/system/
HALO_UID=$(id -u halo)
sed -i "s@XDG_RUNTIME_DIR=/run/user/1000@XDG_RUNTIME_DIR=/run/user/${HALO_UID}@" /etc/systemd/system/halo-kiosk.service
cp "$APP/device/labwc/rc.xml" /etc/halo/labwc/rc.xml
install -m 0755 "$APP/device/labwc/autostart" /etc/halo/labwc/autostart
install -m 0755 "$APP/device/browser.sh" /usr/local/bin/halo-browser
bash "$APP/device/configure-kiosk.sh" "$APP"
systemctl daemon-reload
systemctl enable halo-update-recover.service halo-update.timer
systemctl start halo-update.timer
