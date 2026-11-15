import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
test('update extraction rejects traversal and symlinks outside the application', async () => {
  const root = await mkdtemp(join(tmpdir(), 'halo-archive-'));
  try {
    for (const mode of ['traversal', 'symlink']) {
      const archive = join(root, `${mode}.tar.gz`);
      const make = spawnSync('python3', ['-c', `import tarfile,sys,io
with tarfile.open(sys.argv[1],'w:gz') as t:
 i=tarfile.TarInfo('../outside' if sys.argv[2]=='traversal' else 'halo/link')
 if sys.argv[2]=='symlink': i.type=tarfile.SYMTYPE; i.linkname='../../outside'
 t.addfile(i)
`, archive, mode], { encoding: 'utf8' });
      assert.equal(make.status, 0, make.stderr);
      const result = spawnSync('python3', [resolve('device/update-archive.py'), archive, join(root, 'stage')], { encoding: 'utf8' });
      assert.notEqual(result.status, 0); assert.match(result.stderr, /Unsafe|escapes/);
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});
