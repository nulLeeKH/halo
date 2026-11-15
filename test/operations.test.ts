import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { Engine } from '../server/engine.js';
test('device and image shell scripts parse without executing system mutations', async () => {
  const scripts = ['image/build.sh', 'scripts/release.sh', ...((await readdir('device')).filter(f => f.endsWith('.sh')).map(f => `device/${f}`)), 'image/stage/00-run.sh', 'image/stage/01-run-chroot.sh'];
  for (const file of scripts) { const check = spawnSync('bash', ['-n', file], { encoding: 'utf8' }); assert.equal(check.status, 0, `${file}: ${check.stderr}`); }
  if (process.platform !== 'linux') { const run = spawnSync('bash', ['image/build.sh'], { encoding: 'utf8' }); assert.equal(run.status, 2); assert.match(run.stderr, /native/); }
});
test('slow network requests do not block corrected configuration or photo scans', async () => {
  const root = await mkdtemp(join(tmpdir(), 'halo-config-')); const config = join(root, 'config.yaml');
  await mkdir(join(root, 'photos')); await writeFile(config, 'display:\n  rotation: 0');
  const originalFetch = globalThis.fetch;
  let rejectRequest: ((e: Error) => void) | undefined;
  globalThis.fetch = () => new Promise<Response>((_resolve, reject) => { rejectRequest = reject; });
  const engine = new Engine(root, join(root, 'cache'), config);
  try {
    await engine.start(); await new Promise(r => setTimeout(r, 40));
    await writeFile(config, 'display:\n  rotation: 90'); await engine.tick();
    assert.equal(engine.state().settings.rotation, 90);
    await writeFile(config, 'display:\n  rotation: 45'); await engine.tick();
    assert.equal(engine.state().errors[0].path, 'display.rotation');
    assert.equal(engine.state().settings.rotation, 90, 'last good settings remain active');
  } finally { engine.stop(); rejectRequest?.(new Error('offline')); await new Promise(r => setTimeout(r, 40)); globalThis.fetch = originalFetch; await rm(root, { recursive: true, force: true }); }
});
