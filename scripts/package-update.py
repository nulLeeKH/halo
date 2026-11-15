#!/usr/bin/env python3
"""Package the built app and Linux ARM64 dependencies with its update manifest."""
import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import tarfile
from datetime import datetime, timezone

ROOT = Path(__file__).resolve().parent.parent
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('--runtime', type=Path, default=ROOT / 'image/work/runtime')
args = parser.parse_args()
subprocess.run(['python3', str(ROOT / 'scripts/prepare-media.py')], check=True)
release = ROOT / 'release'
release.mkdir(exist_ok=True)
archive = release / 'halo-update-arm64.tar.gz'

def owner(info):
    info.uid = info.gid = 0
    info.uname = info.gname = 'root'
    info.pax_headers = {}
    return info

with tarfile.open(archive, 'w:gz', compresslevel=3, dereference=False) as target:
    for name in ['dist', 'assets', 'device', 'package.json', 'package-lock.json', 'LICENSE']:
        target.add(ROOT / name, arcname=f'halo/{name}', filter=owner)
    target.add(args.runtime / 'node_modules', arcname='halo/node_modules', filter=owner)
manifest = {
    'format': 1, 'target': 'linux-arm64', 'node_major': 24,
    'version': json.loads((ROOT / 'package.json').read_text())['version'],
    'built_at': datetime.now(timezone.utc).isoformat(),
    'asset': archive.name, 'bytes': archive.stat().st_size,
    'sha256': hashlib.sha256(archive.read_bytes()).hexdigest(),
}
manifest_path = release / 'halo-update.json'
manifest_path.write_text(json.dumps(manifest, indent=2) + '\n')
print('App update ready:', archive.name, manifest_path.name)
print('Version:', manifest['version'], 'SHA-256:', manifest['sha256'])
