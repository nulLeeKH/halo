#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3 scripts/prepare-media.py
npm run check
npm test
npm run build
VERSION=$(node -p "require('./package.json').version")
mkdir -p release
STAGE=$(mktemp -d)
trap 'rm -rf "$STAGE"' EXIT
mkdir -p "$STAGE/halo/data/photos"
cp -R dist assets device "$STAGE/halo/"
mkdir -p "$STAGE/halo/image"
cp image/build.sh image/build-offline.py "$STAGE/halo/image/"
cp -R image/stage "$STAGE/halo/image/"
mkdir -p "$STAGE/halo/scripts"
cp scripts/prepare-media.py scripts/package-update.py "$STAGE/halo/scripts/"
cp package.json package-lock.json "$STAGE/halo/"
cp data/config.example.yaml "$STAGE/halo/data/"
cp README.md LICENSE "$STAGE/halo/"
cp -R docs "$STAGE/halo/"
COPYFILE_DISABLE=1 tar -czf "release/halo-${VERSION}.tar.gz" -C "$STAGE" halo
node --input-type=module -e 'import{readFileSync,writeFileSync}from"node:fs";import{createHash}from"node:crypto";const f=process.argv[1];writeFileSync(f+".sha256",createHash("sha256").update(readFileSync(f)).digest("hex")+"  "+f.split("/").pop()+"\n")' "release/halo-${VERSION}.tar.gz"
echo "release/halo-${VERSION}.tar.gz"
