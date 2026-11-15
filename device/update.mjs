#!/usr/bin/env node
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';
import { parse } from 'yaml';
import { checkManifest, checkArchive, releaseAsset, activate, installedHash, recoverInterrupted, assetName } from './update-core.mjs';

const command = (file, args = []) => execFileSync(file, args, { stdio: 'inherit', timeout: 60000 });
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function download(url, limit) {
  if (!url.startsWith('https://')) throw new Error('Updates require HTTPS');
  const response = await fetch(url, { signal: AbortSignal.timeout(180000), headers: { 'User-Agent': 'HALO-update', Accept: 'application/octet-stream' } });
  if (!response.ok || !response.body || !response.url.startsWith('https://')) throw new Error('Update download failed');
  const parts = []; let bytes = 0;
  for await (const part of response.body) { bytes += part.length; if (bytes > limit) throw new Error('Update download exceeds size limit'); parts.push(part); }
  return Buffer.concat(parts);
}
async function main() {
  if (process.platform !== 'linux' || process.arch !== 'arm64' || process.getuid?.() !== 0) throw new Error('Run as root on the HALO ARM64 device');
  const lock = '/run/halo-update.lock';
  try { await mkdir(lock); } catch (error) { if (error.code === 'EEXIST') return; throw error; }
  let stage;
  try {
    await recoverInterrupted();
    if (process.argv.includes('--recover')) return;
    const config = parse(await readFile('/boot/firmware/HALO/config.yaml', 'utf8'));
    const updates = config?.updates;
    if (updates?.enabled !== true) { console.log('HALO app updates are disabled.'); return; }
    const repository = updates.repository ?? 'nulLeeKH/halo';
    if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('Configure updates.repository first');
    const releaseBytes = await download(`https://api.github.com/repos/${repository}/releases/latest`, 2 * 1024 ** 2);
    const release = JSON.parse(releaseBytes);
    if (release.draft || release.prerelease) return;
    const manifest = checkManifest(await download(releaseAsset(release, repository, 'halo-update.json'), 64 * 1024));
    if (Number(process.versions.node.split('.')[0]) !== manifest.node_major) throw new Error('Update requires a different Node runtime; use a new SD image');
    if (await installedHash() === manifest.sha256) { console.log('HALO app is up to date.'); return; }
    const available = execFileSync('/bin/df', ['-Pk', '/opt'], { encoding: 'utf8' }).trim().split('\n').at(-1).trim().split(/\s+/)[3];
    if (Number(available) * 1024 < 2 * 1024 ** 3) throw new Error('App update needs at least 2 GiB free');
    stage = await mkdtemp('/opt/.halo-update-');
    const archive = await download(releaseAsset(release, repository, assetName), manifest.bytes);
    checkArchive(archive, manifest);
    await writeFile(join(stage, assetName), archive, { mode: 0o600 });
    command('/usr/bin/python3', [join(dirname(fileURLToPath(import.meta.url)), 'update-archive.py'), join(stage, assetName), stage]);
    const candidate = join(stage, 'halo');
    command('/opt/halo-node/bin/node', ['--check', join(candidate, 'dist/server/index.js')]);
    const services = ['halo-watchdog.timer', 'halo-kiosk.service', 'halo.service'];
    await activate(candidate, manifest, {
      stop: async () => command('/usr/bin/systemctl', ['stop', ...services]),
      configure: async () => command('/bin/bash', ['/opt/halo/device/install-update-support.sh']),
      start: async () => command('/usr/bin/systemctl', ['start', 'halo.service', 'halo-kiosk.service', 'halo-watchdog.timer']),
      sync: async () => command('/bin/sync'),
      healthy: async () => {
        const began = Date.now();
        for (let i = 0; i < 45; i++) {
          try {
            const response = await fetch('http://127.0.0.1:8787/api/health', { signal: AbortSignal.timeout(2000) });
            const health = await response.json();
            if (response.ok && health.configurationValid && Date.now() - began > 17000 && health.heartbeatAgeSeconds < 10) return true;
          } catch { /* Wait for the server and the newly started browser. */ }
          await sleep(2000);
        }
        return false;
      },
    });
    console.log(`HALO app updated: ${manifest.sha256}`);
  } finally { if (stage) await rm(stage, { recursive: true, force: true }); await rm(lock, { recursive: true, force: true }); }
}
main().catch(error => { console.error(`HALO update: ${error.message}`); process.exitCode = 1; });
