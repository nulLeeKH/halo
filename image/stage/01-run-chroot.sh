#!/bin/bash -e
cd /opt/halo
HALO_IMAGE_BUILD=1 bash device/install.sh
# The locked appliance user must never receive a password/setup prompt.
rm -f /etc/xdg/autostart/piwiz.desktop
