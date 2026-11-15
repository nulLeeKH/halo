#!/bin/bash
set -euo pipefail
[[ $(uname -s) == Linux ]] || { echo 'Image creation requires native Debian/Raspberry Pi OS Linux; macOS can build the app/release only.' >&2; exit 2; }
[[ $(id -u) == 0 ]] || { echo 'Run image/build.sh as root on the Linux build host.' >&2; exit 2; }
cd "$(dirname "$0")/.."
HALO_ROOT=$(pwd -P)
[[ -f dist/server/index.js && -f package-lock.json ]] || { echo 'Build the HALO app first, or extract a release.' >&2; exit 2; }
PIGEN_REF=c851f00178c64b87a86c06c2be216bd89d62e55b
PIGEN_DIR="$HALO_ROOT/image/work/pi-gen"
mkdir -p image/work
if [[ ! -d "$PIGEN_DIR/.git" ]]; then git clone --branch arm64 https://github.com/RPi-Distro/pi-gen.git "$PIGEN_DIR"; fi
git -C "$PIGEN_DIR" checkout --detach "$PIGEN_REF"
[[ $(git -C "$PIGEN_DIR" rev-parse HEAD) == "$PIGEN_REF" ]] || exit 1
apt-get update
apt-get install -y coreutils quilt parted debootstrap zerofree zip dosfstools e2fsprogs libcap2-bin rsync xz-utils file git curl bc gpg pigz xxd arch-test bmap-tools kmod qemu-user-binfmt
STAGE="$PIGEN_DIR/stage-halo"
mkdir -p "$STAGE/00-halo/files/payload"
cat > "$STAGE/prerun.sh" <<'STAGE_SCRIPT'
#!/bin/bash -e
if [ ! -d "${ROOTFS_DIR}" ]; then copy_previous; fi
STAGE_SCRIPT
cp image/stage/00-run.sh "$STAGE/00-halo/00-run.sh"
cp image/stage/01-run-chroot.sh "$STAGE/00-halo/01-run-chroot.sh"
cp image/stage/00-packages "$STAGE/00-halo/00-packages"
cp -R dist assets device data/config.example.yaml package.json package-lock.json "$STAGE/00-halo/files/payload/"
# Move only the template into data; never include local config, pictures or cache.
mkdir -p "$STAGE/00-halo/files/payload/data"
mv "$STAGE/00-halo/files/payload/config.example.yaml" "$STAGE/00-halo/files/payload/data/"
printf '%s\n' 'IMG_SUFFIX="-display"' > "$STAGE/EXPORT_IMAGE"
touch "$PIGEN_DIR/stage2/SKIP_IMAGES"
chmod +x "$STAGE/prerun.sh" "$STAGE/00-halo/00-run.sh" "$STAGE/00-halo/01-run-chroot.sh"
# A 4 GiB FAT32 boot volume is visible on Windows/macOS and holds HALO/config.yaml and photos.
# Patch only the pinned exporter and verify the expected line exists before changing it.
python3 - "$PIGEN_DIR/export-image/prerun.sh" <<'PY'
from pathlib import Path
import sys
p=Path(sys.argv[1]); source=p.read_text()
old='BOOT_SIZE="$((512 * 1024 * 1024))"'; new='BOOT_SIZE="$((4096 * 1024 * 1024))"'
if old not in source and new not in source: raise SystemExit('pi-gen boot sizing changed; review exporter')
p.write_text(source.replace(old,new))
PY
PASSWORD=$(od -An -N32 -tx1 /dev/urandom | tr -d ' \n')
cat > "$PIGEN_DIR/halo-config" <<CONFIG
IMG_NAME='halo'
RELEASE='trixie'
DEPLOY_COMPRESSION='xz'
STAGE_LIST='stage0 stage1 stage2 stage-halo'
FIRST_USER_NAME='halo'
FIRST_USER_PASS='$PASSWORD'
DISABLE_FIRST_BOOT_USER_RENAME=1
PASSWORDLESS_SUDO=0
ENABLE_SSH=0
ENABLE_CLOUD_INIT=0
TARGET_HOSTNAME='halo'
TIMEZONE_DEFAULT='Asia/Seoul'
LOCALE_DEFAULT='ko_KR.UTF-8'
WPA_COUNTRY='KR'
CONFIG
chmod 0600 "$PIGEN_DIR/halo-config"
trap 'rm -f "$PIGEN_DIR/halo-config"' EXIT
cd "$PIGEN_DIR"
./build.sh -c halo-config
echo "Images: $PIGEN_DIR/deploy"
