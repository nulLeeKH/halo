import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, readFile, access, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// Device modules intentionally remain plain JavaScript for the preinstalled runtime.
// @ts-expect-error Device module has no TypeScript declaration.
import { checkManifest, checkArchive, releaseAsset, activate, recoverInterrupted } from '../device/update-core.mjs';

test('updates reject unsupported manifests, modified payloads and foreign release assets', () => {
  const bytes = Buffer.from('app');
  const manifest = { format: 1, target: 'linux-arm64', node_major: 24, version: '0.1.0', asset: 'halo-update-arm64.tar.gz', bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  assert.deepEqual(checkManifest(Buffer.from(JSON.stringify(manifest))), manifest);
  assert.throws(() => checkManifest(Buffer.from('{}')), /Unsupported/);
  assert.throws(() => checkManifest(Buffer.from('not json')), /Unsupported/);
  assert.throws(() => checkManifest(Buffer.from('null')), /Unsupported/);
  assert.throws(() => checkManifest(Buffer.from(JSON.stringify({ ...manifest, target: 'linux-x64' }))), /Unsupported/);
  assert.throws(() => checkArchive(Buffer.from('bad'), manifest), /checksum/);
  checkArchive(bytes, manifest);
  assert.throws(() => releaseAsset({ assets: [{ name: 'halo-update.json', browser_download_url: 'https://evil.test/halo-update.json' }] }, 'nulLeeKH/halo', 'halo-update.json'), /missing/);
});

test('successful activation preserves data and a failed health check restores the previous app', async () => {
  const root = await mkdtemp(join(tmpdir(), 'halo-update-'));
  const app = join(root, 'halo'), data = join(root, 'data');
  let healthy = true;
  const ops = { stop: async () => {}, start: async () => {}, configure: async () => {}, sync: async () => {}, healthy: async () => healthy };
  try {
    await mkdir(app); await writeFile(join(app, 'release'), 'old');
    await mkdir(data); await writeFile(join(data, 'config.yaml'), 'private config'); await writeFile(join(data, 'photo.jpg'), 'original');
    const stage = join(root, 'stage'); await mkdir(stage); await writeFile(join(stage, 'release'), 'new');
    await activate(stage, { sha256: 'new' }, ops, root);
    assert.equal(await readFile(join(app, 'release'), 'utf8'), 'new');
    healthy = false;
    const failed = join(root, 'failed'); await mkdir(failed); await writeFile(join(failed, 'release'), 'broken');
    await assert.rejects(activate(failed, { sha256: 'broken' }, ops, root), /health/);
    assert.equal(await readFile(join(app, 'release'), 'utf8'), 'new');
    assert.equal(await readFile(join(data, 'config.yaml'), 'utf8'), 'private config');
    assert.equal(await readFile(join(data, 'photo.jpg'), 'utf8'), 'original');
    await mkdir(join(root, 'halo-previous')); await writeFile(join(root, 'halo-previous/release'), 'recovery');
    await writeFile(join(root, '.halo-update-pending'), 'pending');
    await recoverInterrupted(root);
    assert.equal(await readFile(join(app, 'release'), 'utf8'), 'recovery');
    await assert.rejects(access(join(root, '.halo-update-pending')));
  } finally { await rm(root, { recursive: true, force: true }); }
});
