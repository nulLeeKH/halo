#!/bin/bash
set -euo pipefail
[[ $(uname -s) == Linux && $(id -u) == 0 ]] || { echo 'Run as root on Raspberry Pi OS arm64.' >&2; exit 2; }
[[ $(dpkg --print-architecture) == arm64 ]] || { echo 'HALO targets 64-bit Raspberry Pi OS.' >&2; exit 2; }
cd "$(dirname "$0")/.."
[[ -f dist/server/index.js && -f dist/client/index.html ]] || { echo 'Use the built HALO release.' >&2; exit 1; }
if [[ ${HALO_IMAGE_BUILD:-0} != 1 ]]; then
  [[ $(pwd -P) == /opt/halo ]] || { echo 'Extract the release to /opt/halo first.' >&2; exit 2; }
  apt-get update
  apt-get install -y --no-install-recommends labwc chromium dbus-user-session libpam-systemd seatd network-manager rfkill curl ca-certificates fonts-noto-cjk fonts-noto-core xz-utils ffmpeg libheif1 libheif-plugin-libde265 libheif-examples
fi
bash device/install-node.sh
export PATH="/opt/halo-node/bin:$PATH"
npm ci --omit=dev --no-audit --no-fund
id halo >/dev/null 2>&1 || useradd --create-home --shell /bin/bash halo
for GROUP in video render input; do getent group "$GROUP" >/dev/null || groupadd -r "$GROUP"; usermod -a -G "$GROUP" halo; done
usermod --lock halo
mkdir -p /etc/halo/labwc /var/lib/halo /boot/firmware/HALO/photos
chown halo:halo /var/lib/halo
chmod 0700 /var/lib/halo
if [[ ! -f /boot/firmware/HALO/config.yaml ]]; then cp data/config.example.yaml /boot/firmware/HALO/config.yaml; fi
cp data/config.example.yaml /boot/firmware/HALO/config.example.yaml
cp device/labwc/rc.xml /etc/halo/labwc/rc.xml
install -m 0755 device/labwc/autostart /etc/halo/labwc/autostart
install -m 0755 device/browser.sh /usr/local/bin/halo-browser
cp device/halo*.service device/halo*.timer /etc/systemd/system/
HALO_UID=$(id -u halo)
sed -i "s@XDG_RUNTIME_DIR=/run/user/1000@XDG_RUNTIME_DIR=/run/user/${HALO_UID}@" /etc/systemd/system/halo-kiosk.service
cp device/tmpfiles.conf /etc/tmpfiles.d/halo.conf
bash /opt/halo/device/configure-kiosk.sh
# The browser only needs read access to the PC-editable boot volume.
chown -R root:root /opt/halo
chmod -R a+rX /opt/halo
systemctl enable NetworkManager systemd-timesyncd halo.service halo-config.service halo-kiosk.service halo-watchdog.timer
systemctl disable getty@tty1.service ssh.service 2>/dev/null || true
systemctl mask userconfig.service
mkdir -p /etc/cloud
touch /etc/cloud/cloud-init.disabled
systemctl set-default graphical.target
if [[ ${HALO_IMAGE_BUILD:-0} != 1 ]]; then systemd-tmpfiles --create /etc/tmpfiles.d/halo.conf; systemctl daemon-reload; fi
bash /opt/halo/device/install-update-support.sh
echo 'HALO installed. Edit /boot/firmware/HALO/config.yaml and add photos before rebooting.'
