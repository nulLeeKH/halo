# Raspberry Pi setup and image builds

One image runs on every 64-bit Raspberry Pi (3, 3+, 4, 400, 5, Zero 2 W) with an HDMI monitor, on Raspberry Pi OS Trixie 64-bit. Nothing in the image is specific to one model. The reference device is a Raspberry Pi 3 Model B with 1 GB RAM; older 32-bit-only models (Pi 1, Pi 2 and the original Zero) cannot run it, and the 512 MB Zero 2 W is untested and may be short of memory for Chromium. An earlier image has booted on a real Pi 3 Model B. Each new build still needs hardware testing, including rotation, GPU acceleration and sustained operation.

## Ready-to-flash test image

Flash `halo-<version>-arm64.img.xz` from [Releases](https://github.com/nulLeeKH/halo/releases) to a 16 GB or larger SD card (a local build writes it to `release/`). Imager and Etcher accept the compressed file directly. SHA-256 and build-manifest files are alongside it. `hardware_boot_verified` remains `false` for a rebuild that has not been tested on hardware.

Edit `bootfs/HALO/config.yaml`, add pictures to `bootfs/HALO/photos`, safely eject and power on. HALO starts instead of the desktop login. First boot prepares bundled runtime files and fonts, so it can take longer than later boots. No network package downloads or terminal interaction are required.

The image is assembled from the checksum-verified 2026-10-06 Raspberry Pi OS Desktop 64-bit image. labwc and Chromium provide the kiosk session. Assembly does not use a VM, container or ARM emulator. Node.js and Sharp are Linux ARM64 binaries; fonts are verified Debian packages.

To rebuild, install `e2fsprogs`, `mtools` and `xz`, prepare the base OS, Node ARM64, Linux ARM64 dependencies and offline font packages under `image/work`, then run:

```sh
npm run build
python3 image/build-offline.py
```

The script validates the base image, binary architecture, package checksums, service files, payload readback, filesystem and output checksum. This does not replace hardware testing.

## Storage

The first partition is a PC-readable 4 GiB FAT32 boot volume:

```text
bootfs/
  HALO/
    config.yaml
    config.example.yaml
    photos/
```

The second ext4 partition stores the OS, app and cache. The OS expands it to the remaining card space on first boot. macOS and Windows normally expose only the first partition without additional Linux-filesystem tools.

Photo capacity is 4 GiB minus boot files. FAT32 files must be smaller than 4 GiB, and the app's per-photo limit is lower. Resized JPEG copies are cached on Linux storage, including HEIC/HEIF imports. The image includes a checksum-verified ARM64 HEIF tool, and the OS supplies FFmpeg, libheif and its HEVC decoder plugin. Original files remain unchanged. Safely eject before removing the card.

Flashing an image overwrites the card, including user data. Back up `HALO/config.yaml` and `HALO/photos` first. Use an app update to preserve these directories; see [updates](updates.md).

## Install on a development Pi

Create `release/halo-0.1.0.tar.gz` with `npm run release`, copy it to the Pi and run:

```sh
sudo tar -xzf halo-0.1.0.tar.gz -C /opt
cd /opt/halo
sudo bash device/install.sh
```

The installer downloads OS packages and checksum-verifies Node.js 24.14.1 arm64. Node lives in `/opt/halo-node`. Services run as the password-locked `halo` user and listen only on 127.0.0.1. SSH is disabled. Normal device owners use the prepared SD image instead.

## Alternative native pi-gen build

This path builds on native Linux without a VM or container. A Raspberry Pi OS arm64 build host is recommended. x86 Linux also needs ARM binfmt support. This path does not run on macOS.

```sh
# When using the app source rather than the built release:
npm ci
npm run build

# On the Linux image-build host:
sudo bash image/build.sh
```

The release archive already includes compiled files. The build pins pi-gen arm64 commit `c851f00178c64b87a86c06c2be216bd89d62e55b` and runs stage0, stage1, stage2 and HALO. Build inputs require network access and installation requires root. The script does not flash an attached card.

Output is under `image/work/pi-gen/deploy`. First-boot account setup and cloud-init are disabled; the temporary build password is locked. Only app files and example settings are bundled. Apt repositories are not snapshot-pinned, so bit-for-bit reproducibility is not guaranteed. pi-gen records OS package versions in its `.info` output.

## Startup and recovery

| Component | Role |
| --- | --- |
| halo-config.service | Validate YAML and apply timezone / NetworkManager Wi-Fi settings at boot |
| halo.service | Run the local server; restart three seconds after exit |
| halo-kiosk.service | Start Wayland/labwc on tty1 and Chromium in fullscreen |
| halo-browser | Wait for the server and restart an exited browser |
| halo-watchdog.timer | Check server and screen heartbeats periodically |

Startup does not wait for internet access. Browser profiles are under `/run`; cached data and display copies are under `/var/lib/halo`. Originals remain unchanged. NetworkManager retries failed wireless connections.

For development diagnostics, use `systemctl status halo halo-kiosk` and `curl http://127.0.0.1:8787/api/health` on the Pi. Normal use should not require a keyboard or terminal.

## Before a public image release

1. Flash a fresh card and edit configuration / photos from Windows and macOS.
2. Confirm first startup and readable configuration errors without internet.
3. Receive weather and two real ICS feeds, disconnect internet and reboot.
4. Test all four rotations and both screen orientations.
5. Terminate the server and browser separately and verify recovery.
6. Freeze screen responsiveness and verify watchdog recovery.
7. Run high-resolution photos for at least 72 hours and monitor memory / temperature.
8. Compare official holiday data and inspect the image for personal data and device-specific identifiers.
9. Verify app updates preserve settings and photos, including failed-update rollback.

Official references: [Raspberry Pi kiosk](https://www.raspberrypi.com/tutorials/how-to-use-a-raspberry-pi-in-kiosk-mode/), [pi-gen](https://github.com/RPi-Distro/pi-gen), [NetworkManager configuration](https://www.raspberrypi.com/documentation/computers/configuration.html).
