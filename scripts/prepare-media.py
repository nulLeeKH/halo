#!/usr/bin/env python3
"""Bundle a checksum-pinned HEIF tool without replacing Raspberry Pi OS libraries."""
from pathlib import Path
import hashlib
import io
import json
import os
import struct
import subprocess
import tarfile
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
NAME = 'libheif-examples_1.19.8-1+deb13u1_arm64.deb'
URL = 'https://deb.debian.org/debian/pool/main/libh/libheif/' + NAME
DIGEST = '57ff46fea3facaca904ca1d023fc9a6ac8caa3b0ae940cf667ae200dc1c92e2a'
cache = ROOT / 'image/work/debs' / NAME
cache.parent.mkdir(parents=True, exist_ok=True)
if not cache.exists():
    with urllib.request.urlopen(URL, timeout=60) as source:
        cache.write_bytes(source.read())
if hashlib.sha256(cache.read_bytes()).hexdigest() != DIGEST:
    raise SystemExit('HEIF package checksum mismatch')
entries = subprocess.check_output(['ar', 't', str(cache)], text=True).splitlines()
member = next(name for name in entries if name.startswith('data.tar.'))
data = subprocess.check_output(['ar', 'p', str(cache), member])
out = ROOT / 'assets/media/linux-arm64'
out.mkdir(parents=True, exist_ok=True)
with tarfile.open(fileobj=io.BytesIO(data), mode='r:*') as archive:
    tool = archive.extractfile('./usr/bin/heif-convert').read()
    if tool[:4] != b'\x7fELF' or struct.unpack_from('<H', tool, 18)[0] != 183:
        raise SystemExit('HEIF tool is not Linux AArch64')
    (out / 'heif-convert').write_bytes(tool)
    os.chmod(out / 'heif-convert', 0o755)
    (out / 'COPYRIGHT').write_bytes(archive.extractfile('./usr/share/doc/libheif-examples/copyright').read())
(out / 'manifest.json').write_text(json.dumps({'source': URL, 'package_sha256': DIGEST,
    'binary_sha256': hashlib.sha256(tool).hexdigest(), 'version': '1.19.8-1+deb13u1'}, indent=2) + '\n')
print('Verified and prepared Linux ARM64 HEIF tool. Uses system libheif and HEVC decoder plugin.')
