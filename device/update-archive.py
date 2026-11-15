#!/usr/bin/env python3
"""Validate and extract a HALO app update archive into a new staging directory."""
import pathlib
import sys
import tarfile

archive, destination = map(pathlib.Path, sys.argv[1:])
with tarfile.open(archive, 'r:gz') as source:
    members = source.getmembers()
    size = 0
    names = set()
    for member in members:
        path = pathlib.PurePosixPath(member.name)
        if not path.parts or path.parts[0] != 'halo' or path.is_absolute() or '..' in path.parts:
            raise SystemExit('Unsafe archive path')
        if member.name in names:
            raise SystemExit('Duplicate archive entry')
        names.add(member.name)
        if not (member.isdir() or member.isfile() or member.issym()):
            raise SystemExit('Unsupported archive entry')
        size += member.size
        if size > 1024 ** 3 or len(members) > 50000:
            raise SystemExit('Update exceeds extraction limits')
        if member.issym():
            link = pathlib.PurePosixPath(member.linkname)
            if link.is_absolute():
                raise SystemExit('Unsafe archive symlink')
            target = destination.joinpath(*path.parent.parts, *link.parts).resolve()
            if not target.is_relative_to((destination / 'halo').resolve()):
                raise SystemExit('Symlink escapes application directory')
    required = {'halo/dist/server/index.js', 'halo/dist/client/index.html', 'halo/package.json', 'halo/device/update.mjs', 'halo/node_modules/sharp/package.json'}
    if not required.issubset(names):
        raise SystemExit('Incomplete app update')
    source.extractall(destination, members=members, filter='data')
