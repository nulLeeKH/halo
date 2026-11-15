import { createHash } from 'node:crypto';
import { readFile, writeFile, rename, rm, access } from 'node:fs/promises';
import { join } from 'node:path';

export const assetName = 'halo-update-arm64.tar.gz';
// Releases are trusted as published on GitHub over HTTPS; the manifest describes the archive to expect.
export function checkManifest(raw) {
  let m;
  try { m = JSON.parse(raw); } catch { throw new Error('Unsupported update manifest'); }
  if (!m || m.format !== 1 || m.target !== 'linux-arm64' || m.node_major !== 24 || m.asset !== assetName || !/^[a-f0-9]{64}$/.test(m.sha256) || !Number.isSafeInteger(m.bytes) || m.bytes < 1 || m.bytes > 150 * 1024 ** 2 || typeof m.version !== 'string') throw new Error('Unsupported update manifest');
  return m;
}
export function checkArchive(data, manifest) {
  if (data.length !== manifest.bytes || createHash('sha256').update(data).digest('hex') !== manifest.sha256) throw new Error('Update checksum mismatch');
}
export function releaseAsset(release, repository, name) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('Invalid GitHub repository');
  const asset = release.assets?.find(a => a.name === name);
  const prefix = `https://github.com/${repository}/releases/download/`;
  if (!asset?.browser_download_url?.startsWith(prefix) || new URL(asset.browser_download_url).pathname.split('/').at(-1) !== name) throw new Error(`Release asset missing: ${name}`);
  return asset.browser_download_url;
}
const exists = path => access(path).then(() => true, () => false);
// The previous directory also serves as recovery input if power is lost between renames.
export async function recoverInterrupted(root = '/opt') {
  const app = join(root, 'halo'), previous = join(root, 'halo-previous');
  const marker = join(root, '.halo-update-pending');
  if (await exists(marker)) {
    if (await exists(previous)) { await rm(app, { recursive: true, force: true }); await rename(previous, app); }
    await rm(marker, { force: true });
  } else if (!(await exists(app)) && await exists(previous)) await rename(previous, app);
}
export async function activate(candidate, manifest, ops, root = '/opt') {
  const app = join(root, 'halo'), previous = join(root, 'halo-previous'), marker = join(root, '.halo-update-pending');
  await recoverInterrupted(root);
  await writeFile(join(candidate, '.halo-release.json'), JSON.stringify(manifest));
  await ops.stop();
  let moved = false, switched = false;
  try {
    await rm(previous, { recursive: true, force: true });
    await writeFile(marker, 'pending\n');
    await ops.sync();
    await rename(app, previous); moved = true;
    await rename(candidate, app); switched = true;
    await ops.configure(); await ops.start();
    if (!(await ops.healthy())) throw new Error('New release failed its health check');
    await rm(marker, { force: true }); await ops.sync();
  } catch (error) {
    if (moved) {
      await ops.stop().catch(() => {});
      if (switched) await rm(app, { recursive: true, force: true });
      await rename(previous, app);
      await ops.configure(); await ops.start();
    } else await ops.start();
    await rm(marker, { force: true }); await ops.sync();
    throw error;
  }
}
export async function installedHash(app = '/opt/halo') {
  try { return JSON.parse(await readFile(join(app, '.halo-release.json'), 'utf8')).sha256; } catch { return null; }
}
