#!/bin/bash
set -euo pipefail
[[ $(uname -s) == Linux && $(id -u) == 0 ]] || exit 2
echo 'HALO: preparing the display. No network installation is required.'
if [[ -f /opt/halo-offline.tar.gz ]]; then
  tar --extract --gzip --file /opt/halo-offline.tar.gz --directory / --no-same-owner
fi
[[ -x /opt/halo-node/bin/node && -f /opt/halo/dist/server/index.js ]] || { echo 'HALO: incomplete image payload.' >&2; exit 1; }
if ! id halo >/dev/null 2>&1; then
  if getent passwd 1000 >/dev/null; then useradd --create-home --shell /bin/bash halo;
  else useradd --uid 1000 --create-home --shell /bin/bash halo; fi
fi
usermod --lock halo
for GROUP in video render input; do getent group "$GROUP" >/dev/null || groupadd -r "$GROUP"; usermod -a -G "$GROUP" halo; done
install -d -m 0700 -o halo -g halo /var/lib/halo /run/halo-browser
mkdir -p /etc/halo/labwc /etc/tmpfiles.d /boot/firmware/HALO/photos
cp /opt/halo/device/labwc/rc.xml /etc/halo/labwc/rc.xml
install -m 0755 /opt/halo/device/labwc/autostart /etc/halo/labwc/autostart
install -m 0755 /opt/halo/device/browser.sh /usr/local/bin/halo-browser
cp /opt/halo/device/tmpfiles.conf /etc/tmpfiles.d/halo.conf
bash /opt/halo/device/configure-kiosk.sh
HALO_UID=$(id -u halo)
sed -i "s@XDG_RUNTIME_DIR=/run/user/1000@XDG_RUNTIME_DIR=/run/user/${HALO_UID}@" /etc/systemd/system/halo-kiosk.service
if [[ -d /opt/halo-offline-debs ]]; then
  # Only packages with dependencies verified against the base image are included.
  dpkg -i /opt/halo-offline-debs/*.deb
fi
bash /opt/halo/device/install-update-support.sh
systemctl daemon-reload
touch /var/lib/halo/provisioned
rm -f /opt/halo-offline.tar.gz
echo 'HALO: ready. Starting the display.'
