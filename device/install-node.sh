#!/bin/bash
set -euo pipefail
[[ $(uname -s) == Linux && $(id -u) == 0 ]] || { echo 'Run as root on native Linux.' >&2; exit 2; }
[[ $(dpkg --print-architecture) == arm64 ]] || { echo 'HALO image targets arm64.' >&2; exit 2; }
VERSION=24.14.1
ARCHIVE="node-v${VERSION}-linux-arm64.tar.xz"
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
curl --fail --location --retry 3 "https://nodejs.org/dist/v${VERSION}/${ARCHIVE}" -o "$WORK/$ARCHIVE"
curl --fail --location --retry 3 "https://nodejs.org/dist/v${VERSION}/SHASUMS256.txt" -o "$WORK/SHASUMS256.txt"
EXPECTED=71e427e28b78846f201d4d5ecc30cb13d1508ca099ef3871889a1256c7d6f67e
PUBLISHED=$(awk -v name="$ARCHIVE" '$2 == name { print $1 }' "$WORK/SHASUMS256.txt")
[[ "$EXPECTED" == "$PUBLISHED" ]] || { echo 'Node checksum mismatch.' >&2; exit 1; }
printf '%s  %s\n' "$EXPECTED" "$WORK/$ARCHIVE" | sha256sum --check --status
mkdir -p /opt/halo-node
tar -xJf "$WORK/$ARCHIVE" -C /opt/halo-node --strip-components=1
