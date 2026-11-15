import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readdir, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import sharp from 'sharp';

const execute = promisify(execFile);
const ffmpeg = () => process.env.HALO_FFMPEG || 'ffmpeg';
const ffprobe = () => process.env.HALO_FFPROBE || 'ffprobe';
const heif = () => {
  const bundled = resolve('assets/media/linux-arm64/heif-convert');
  return process.env.HALO_HEIF_DECODER || (process.platform === 'linux' && process.arch === 'arm64' && existsSync(bundled) ? bundled : 'heif-convert');
};
export const IMAGE_EXTENSIONS = /\.(jpe?g|png|webp|avif|tiff?|heic|heif|bmp)$/i;
// Keep conversion memory/CPU bounded. Never resolve remote media from a local file.
const inputOptions = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-y', '-threads', '1', '-filter_threads', '1', '-protocol_whitelist', 'file,pipe'];
async function runFFmpeg(args: string[], timeout = 120_000): Promise<void> {
  await execute(ffmpeg(), [...inputOptions, ...args], { timeout, maxBuffer: 256 * 1024 });
}
async function jpeg(input: string, output: string): Promise<void> {
  await sharp(input, { limitInputPixels: 100_000_000, failOn: 'error' }).rotate()
    .resize(1920, 1920, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#101713' })
    .jpeg({ quality: 88, mozjpeg: true }).toFile(output);
}
export async function convertImage(input: string, output: string, cacheDir: string): Promise<void> {
  const temporary = await mkdtemp(join(cacheDir, '.media-'));
  const result = join(temporary, 'display.jpg');
  try {
    try { await jpeg(input, result); }
    catch (error) {
      if (/\.(heic|heif)$/i.test(input)) {
        // Sharp can read dimensions without the optional HEVC decoder. Check limits first.
        const metadata = await sharp(input, { limitInputPixels: 100_000_000 }).metadata();
        if (!metadata.width || !metadata.height || metadata.width * metadata.height > 100_000_000) throw error;
        const decoded = join(temporary, 'decoded.jpg');
        await execute(heif(), ['-q', '95', input, decoded], { timeout: 120_000, maxBuffer: 256 * 1024 });
        // HEIF containers can hold several images; display the primary/first one only.
        const files = (await readdir(temporary)).filter(n => /^decoded(?:-\d+)?\.jpg$/.test(n)).sort();
        if (!files.length) throw error;
        await jpeg(join(temporary, files[0]), result);
      } else {
        const { stdout } = await execute(ffprobe(), ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-select_streams', 'v:0',
          '-show_entries', 'stream=width,height', '-of', 'json', input], { timeout: 30_000, maxBuffer: 256 * 1024 });
        const stream = JSON.parse(stdout).streams?.[0];
        if (!stream || !Number.isSafeInteger(stream.width) || !Number.isSafeInteger(stream.height)
          || stream.width <= 0 || stream.height <= 0 || stream.width * stream.height > 100_000_000) throw error;
        const decoded = join(temporary, 'decoded.png');
        await runFFmpeg(['-i', input, '-map', '0:v:0', '-frames:v', '1', '-an', '-sn', '-dn', '-vf', "scale=w='min(1920,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease", decoded], 120_000);
        await jpeg(decoded, result);
      }
    }
    await rename(result, output);
  } finally { await rm(temporary, { recursive: true, force: true }); }
}
