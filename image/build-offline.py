#!/usr/bin/env python3
"""Assemble a Pi image on macOS/Linux without mounting or executing ARM code."""
from __future__ import annotations

import argparse
import hashlib
import json
import lzma
import os
from pathlib import Path
import shutil
import struct
import subprocess
import tarfile

ROOT = Path(__file__).resolve().parent.parent
BASE_URL = 'https://downloads.raspberrypi.com/raspios_arm64/images/raspios_arm64-2026-10-06/2026-10-06-raspios-trixie-arm64.img.xz'
BASE_SHA256 = '2e0024bca282503a5cb6755500cbd7998cfc141c8f452808b59f9178623d2f0d'
GIB = 1024 ** 3
CHUNK = 8 * 1024 ** 2


def tool(name: str) -> str:
    found = shutil.which(name)
    if found:
        return found
    for path in [Path('/opt/homebrew/opt/e2fsprogs/sbin') / name, Path('/usr/local/opt/e2fsprogs/sbin') / name]:
        if path.is_file():
            return str(path)
    raise SystemExit(f'Required tool not found: {name}. Install e2fsprogs and mtools.')


def run(args: list[str], *, acceptable=(0,), **kwargs) -> subprocess.CompletedProcess:
    result = subprocess.run(args, **kwargs)
    if result.returncode not in acceptable:
        raise SystemExit(f'Command failed ({result.returncode}): {args[0]}')
    return result


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open('rb') as source:
        while block := source.read(CHUNK):
            h.update(block)
    return h.hexdigest()


def copy_segment(source: Path, destination: Path, offset: int, size: int) -> None:
    with source.open('rb') as src, destination.open('wb') as dst:
        src.seek(offset)
        remaining = size
        while remaining:
            block = src.read(min(CHUNK, remaining))
            if not block:
                raise SystemExit('Unexpected end of image')
            if not block.strip(b'\0'):
                dst.seek(len(block), 1)
            else:
                dst.write(block)
            remaining -= len(block)
        dst.truncate(size)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--runtime', type=Path, default=ROOT / 'image/work/runtime')
    parser.add_argument('--node', type=Path, default=ROOT / 'image/work/node')
    parser.add_argument('--base', type=Path, default=ROOT / 'image/work/raspios-base.img.xz')
    parser.add_argument('--debs', type=Path, default=ROOT / 'image/work/debs')
    version = json.loads((ROOT / 'package.json').read_text())['version']
    parser.add_argument('--output', type=Path, default=ROOT / f'release/halo-{version}-arm64.img')
    parser.add_argument('--skip-compress', action='store_true')
    args = parser.parse_args()
    debugfs, fsck, resize = tool('debugfs'), tool('e2fsck'), tool('resize2fs')
    mcopy, mformat, mdir = tool('mcopy'), tool('mformat'), tool('mdir')
    work = ROOT / 'image/work/offline'
    work.mkdir(parents=True, exist_ok=True)
    args.output.parent.mkdir(parents=True, exist_ok=True)

    sharp = args.runtime / 'node_modules/@img/sharp-linux-arm64/lib/sharp-linux-arm64.node'
    for binary in [args.node / 'bin/node', sharp]:
        with binary.open('rb') as f:
            header = f.read(20)
        if header[:4] != b'\x7fELF' or struct.unpack_from('<H', header, 18)[0] != 183:
            raise SystemExit(f'Not a Linux AArch64 binary: {binary}')
    if not (ROOT / 'dist/server/index.js').is_file():
        raise SystemExit('Build the app first: npm run build')
    if not args.base.is_file():
        run(['curl', '--fail', '--location', '--retry', '3', BASE_URL, '-o', str(args.base)])

    base = ROOT / 'image/work/raspios-base.img'
    if not base.is_file():
        print('Expanding official base image...', flush=True)
        with lzma.open(args.base, 'rb') as src, base.open('wb') as dst:
            shutil.copyfileobj(src, dst, CHUNK)
    if sha256(base) != BASE_SHA256:
        raise SystemExit('Official base image SHA-256 mismatch')
    media = ROOT / 'assets/media/linux-arm64'
    if not (media / 'manifest.json').is_file():
        raise SystemExit('Run python3 scripts/prepare-media.py first')
    media_manifest = json.loads((media / 'manifest.json').read_text())
    if sha256(media / 'heif-convert') != media_manifest['binary_sha256']:
        raise SystemExit('HEIF decoder checksum mismatch')
    mbr = bytearray(base.open('rb').read(512))
    if mbr[510:512] != b'\x55\xaa':
        raise SystemExit('Missing MBR signature')
    partitions = [struct.unpack_from('<II', mbr, 446 + i * 16 + 8) for i in range(2)]
    original_boot = work / 'original-boot.fat'
    filesystem = work / 'root.ext4'
    print('Copying verified base partitions...', flush=True)
    copy_segment(base, original_boot, partitions[0][0] * 512, partitions[0][1] * 512)
    copy_segment(base, filesystem, partitions[1][0] * 512, partitions[1][1] * 512)

    def read_fs(path: str) -> str:
        result = run([debugfs, '-R', f'cat {path}', str(filesystem)], capture_output=True, text=True)
        return result.stdout

    status = read_fs('/var/lib/dpkg/status')
    installed = {}
    for paragraph in status.split('\n\n'):
        fields = dict(line.split(': ', 1) for line in paragraph.splitlines() if ': ' in line and not line.startswith(' '))
        if fields.get('Status') == 'install ok installed':
            installed[fields['Package']] = fields.get('Version', '')
    required = ['labwc', 'chromium', 'network-manager', 'libpam-systemd', 'curl', 'rfkill', 'ca-certificates', 'ffmpeg', 'libheif1', 'libheif-plugin-libde265']
    missing = [p for p in required if p not in installed]
    if missing:
        raise SystemExit(f'Base image is missing required packages: {missing}')
    extra_packages = []
    metadata = args.debs / 'packages.json'
    if metadata.is_file():
        extra_packages = json.loads(metadata.read_text())
        for package in extra_packages:
            path = args.debs / Path(package['Filename']).name
            if not path.is_file() or sha256(path) != package['SHA256']:
                raise SystemExit(f'Offline package missing or checksum mismatch: {path}')
    if 'fonts-noto-cjk' not in installed and not any(p['Package'] == 'fonts-noto-cjk' for p in extra_packages):
        raise SystemExit('Base image needs the fonts-noto-cjk offline package before assembly')
    print('Base packages verified:', {p: installed[p] for p in required}, flush=True)

    with filesystem.open('r+b') as f:
        f.truncate(8 * GIB)
    run([fsck, '-f', '-p', str(filesystem)], acceptable=(0, 1))
    run([resize, str(filesystem)])

    payload = work / 'halo-offline.tar.gz'

    def root_owner(info: tarfile.TarInfo) -> tarfile.TarInfo:
        info.uid = info.gid = 0
        info.uname = info.gname = 'root'
        info.pax_headers = {}
        return info

    print('Packing offline ARM64 runtime...', flush=True)
    with tarfile.open(payload, 'w:gz', compresslevel=3) as archive:
        for name in ['dist', 'assets', 'device', 'package.json', 'package-lock.json', 'LICENSE']:
            archive.add(ROOT / name, arcname=f'opt/halo/{name}', filter=root_owner)
        archive.add(args.runtime / 'node_modules', arcname='opt/halo/node_modules', filter=root_owner)
        archive.add(args.node, arcname='opt/halo-node', filter=root_owner)
        for package in extra_packages:
            path = args.debs / Path(package['Filename']).name
            archive.add(path, arcname=f'opt/halo-offline-debs/{path.name}', filter=root_owner)

    files = work / 'files'
    files.mkdir(exist_ok=True)
    commands = []

    def quote(value: str | Path) -> str:
        return json.dumps(str(value))

    def exists(path: str) -> bool:
        result = run([debugfs, '-R', f'stat {path}', str(filesystem)], capture_output=True, text=True)
        return 'Inode:' in result.stdout

    def mkdir(path: str) -> None:
        # All added directory names are fixed build inputs, not user data.
        if not exists(path):
            commands.append(f'mkdir {path}')

    def write(source: Path, target: str, executable=False) -> None:
        if exists(target):
            commands.append(f'rm {target}')
        commands.append(f'write {quote(source)} {target}')
        commands.append(f'set_inode_field {target} mode {"0100755" if executable else "0100644"}')

    def symlink(path: str, target: str) -> None:
        if exists(path):
            commands.append(f'rm {path}')
        commands.append(f'symlink {path} {target}')

    for directory in ['/opt', '/usr/local/sbin', '/etc/cloud', '/etc/systemd/system/multi-user.target.wants', '/etc/systemd/system/graphical.target.wants', '/etc/systemd/system/timers.target.wants']:
        mkdir(directory)
    write(payload, '/opt/halo-offline.tar.gz')
    write(ROOT / 'device/provision-offline.sh', '/usr/local/sbin/halo-provision', executable=True)
    for service in sorted((ROOT / 'device').glob('halo*.service')):
        write(service, f'/etc/systemd/system/{service.name}')
    write(ROOT / 'device/halo-watchdog.timer', '/etc/systemd/system/halo-watchdog.timer')
    write(ROOT / 'device/halo-update.timer', '/etc/systemd/system/halo-update.timer')
    for name in ['halo-provision.service', 'halo.service', 'halo-config.service', 'halo-update-recover.service']:
        symlink(f'/etc/systemd/system/multi-user.target.wants/{name}', f'/etc/systemd/system/{name}')
    symlink('/etc/systemd/system/graphical.target.wants/halo-kiosk.service', '/etc/systemd/system/halo-kiosk.service')
    symlink('/etc/systemd/system/timers.target.wants/halo-watchdog.timer', '/etc/systemd/system/halo-watchdog.timer')
    symlink('/etc/systemd/system/timers.target.wants/halo-update.timer', '/etc/systemd/system/halo-update.timer')
    for name in ['halo.service', 'halo-config.service']:
        directory = f'/etc/systemd/system/{name}.d'
        mkdir(directory)
        file = files / f'{name}.conf'
        file.write_text('[Unit]\nRequires=halo-provision.service\nAfter=halo-provision.service\n')
        write(file, f'{directory}/provision.conf')
    for name in ['display-manager.service', 'lightdm.service', 'userconfig.service', 'ssh.service', 'sshd.service', 'getty@tty1.service']:
        symlink(f'/etc/systemd/system/{name}', '/dev/null')
    symlink('/etc/systemd/system/default.target', '/usr/lib/systemd/system/graphical.target')
    empty = files / 'empty'
    empty.write_text('')
    write(empty, '/etc/cloud/cloud-init.disabled')
    batch = work / 'debugfs.commands'
    batch.write_text('\n'.join(commands) + '\n')
    result = run([debugfs, '-w', '-f', str(batch), str(filesystem)], capture_output=True, text=True)
    (work / 'debugfs.log').write_text(result.stdout + result.stderr)
    for marker in ['File not found', 'File exists', 'No free space', 'Usage:', 'Command not found']:
        if marker in result.stdout + result.stderr:
            raise SystemExit(f'debugfs error; inspect {work / "debugfs.log"}')
    if 'Description=Prepare the preinstalled HALO appliance' not in read_fs('/etc/systemd/system/halo-provision.service'):
        raise SystemExit('Provisioning service verification failed')
    extracted_payload = work / 'payload-check.tar.gz'
    run([debugfs, '-R', f'dump /opt/halo-offline.tar.gz {quote(extracted_payload)}', str(filesystem)], capture_output=True)
    if sha256(extracted_payload) != sha256(payload):
        raise SystemExit('Offline payload readback mismatch')
    extracted_payload.unlink()
    run([fsck, '-f', '-n', str(filesystem)])

    print('Preparing PC-editable photo partition...', flush=True)
    boot_files = work / 'boot-files'
    if boot_files.exists():
        shutil.rmtree(boot_files)
    boot_files.mkdir()
    run([mcopy, '-s', '-i', str(original_boot), '::*', str(boot_files)])
    data = boot_files / 'HALO'
    (data / 'photos').mkdir(parents=True, exist_ok=True)
    shutil.copyfile(ROOT / 'data/config.example.yaml', data / 'config.yaml')
    shutil.copyfile(ROOT / 'data/config.example.yaml', data / 'config.example.yaml')
    (data / 'READ-ME.txt').write_text('HALO\nEdit config.yaml and add JPEG/PNG/WebP/AVIF/TIFF/BMP/HEIC/HEIF still images to photos.\nEject the SD card safely before use.\nFirst boot prepares the offline runtime automatically; no downloads or login required.\n')
    # Cloud-init is disabled; the YAML inside HALO is the single setup source.
    for name in ['user-data', 'meta-data', 'network-config', 'userconf', 'userconf.txt', 'ssh', 'ssh.txt']:
        candidate = boot_files / name
        if candidate.is_file():
            candidate.unlink()
    boot = work / 'boot.fat'
    with boot.open('wb') as f:
        f.truncate(4 * GIB)
    run([mformat, '-i', str(boot), '-F', '-v', 'bootfs', '::'])
    run([mcopy, '-s', '-i', str(boot), *map(str, sorted(boot_files.iterdir())), '::/'])
    run([mdir, '-i', str(boot), '::HALO'])

    print('Assembling SD image...', flush=True)
    start_boot = partitions[0][0]
    boot_sectors = 4 * GIB // 512
    alignment = 8 * 1024 ** 2 // 512
    start_root = ((start_boot + boot_sectors + alignment - 1) // alignment) * alignment
    root_sectors = filesystem.stat().st_size // 512
    for index, (kind, start, sectors) in enumerate([(0x0C, start_boot, boot_sectors), (0x83, start_root, root_sectors)]):
        entry = struct.pack('<B3sB3sII', 0, b'\xfe\xff\xff', kind, b'\xfe\xff\xff', start, sectors)
        mbr[446 + index * 16:462 + index * 16] = entry
    mbr[478:510] = b'\0' * 32
    with args.output.open('wb') as output:
        output.truncate((start_root + root_sectors) * 512)
        output.seek(0)
        output.write(mbr)
        for path, start in [(boot, start_boot), (filesystem, start_root)]:
            output.seek(start * 512)
            with path.open('rb') as source:
                while block := source.read(CHUNK):
                    if not block.strip(b'\0'):
                        output.seek(len(block), 1)
                    else:
                        output.write(block)
    manifest = {
        'name': 'HALO', 'version': version,
        'target': '64-bit Raspberry Pi (3, 3+, 4, 400, 5, Zero 2 W) running the bundled Raspberry Pi OS arm64',
        'tested_hardware': ['Raspberry Pi 3 Model B (1 GB RAM)'],
        'base_url': BASE_URL, 'base_sha256': BASE_SHA256,
        'base_packages': {p: installed[p] for p in required},
        'offline_packages': extra_packages,
        'first_boot': 'offline provisioning; no network package installation',
        'partitions': [{'filesystem': 'FAT32', 'start_sector': start_boot, 'sectors': boot_sectors}, {'filesystem': 'ext4', 'start_sector': start_root, 'sectors': root_sectors}],
        'image_bytes': args.output.stat().st_size, 'image_sha256': sha256(args.output),
        'hardware_boot_verified': False,
    }
    if not args.skip_compress:
        print('Compressing image...', flush=True)
        compressed = Path(str(args.output) + '.xz')
        with compressed.open('wb') as output:
            run([tool('xz'), '-T4', '-3', '--stdout', str(args.output)], stdout=output)
        digest = sha256(compressed)
        Path(str(compressed) + '.sha256').write_text(f'{digest}  {compressed.name}\n')
        manifest.update(compressed_bytes=compressed.stat().st_size, compressed_sha256=digest)
    Path(str(args.output) + '.manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(json.dumps(manifest, indent=2), flush=True)


if __name__ == '__main__':
    main()
