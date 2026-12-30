import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { DateTime } from 'luxon';
import { PhotoLibrary } from '../server/photos.js';
import { convertImage } from '../server/media.js';
import { defaults } from '../server/config.js';
const firstSlot = DateTime.fromISO('1970-01-01T00:00:00Z');
const sequential = { ...defaults, background: { ...defaults.background, order: 'sequential' as const, interval: { unit: 'minute' as const, every: 1 } } };
async function prepareAll(library: PhotoLibrary) {
  for (let i = 0; i < library.entries.length; i++) await library.prepareSelection(firstSlot.plus({ minutes: i }), sequential);
}
test('empty folders, corrupt files, EXIF orientation, one photo and directory changes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'halo-photos-'));
  try {
    const input = join(root, 'input'); await mkdir(input);
    const library = new PhotoLibrary(join(root, 'cache'));
    await library.scan(input); assert.equal(library.selection(DateTime.now(), defaults).current, null);
    await sharp({ create: { width: 40, height: 20, channels: 3, background: '#665544' } }).withMetadata({ orientation: 6 }).jpeg().toFile(join(input, 'portrait.jpg'));
    await writeFile(join(input, 'broken.jpg'), 'not an image');
    await library.scan(input); await prepareAll(library); assert.equal(library.entries.filter(e => e.ready).length, 1); assert.ok(library.error?.includes('1'));
    const chosen = library.selection(firstSlot, sequential); assert.equal(chosen.current?.id, chosen.next?.id);
    const metadata = await sharp(library.file(chosen.current!.id)!).metadata(); assert.equal(metadata.width, 20); assert.equal(metadata.height, 40);
    await unlink(join(input, 'portrait.jpg')); await library.scan(input);
    assert.equal(library.selection(firstSlot, sequential).current!.id, chosen.current!.id);
    await unlink(join(input, 'broken.jpg')); await library.scan(input);
    assert.equal(library.selection(firstSlot, sequential).current, null);
    await library.scan(join(root, 'missing')); assert.ok(library.error);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('Finder AppleDouble sidecars are ignored instead of counted as broken pictures', async () => {
  const root = await mkdtemp(join(tmpdir(), 'halo-appledouble-'));
  try {
    const input = join(root, 'input'); await mkdir(input);
    const jpeg = await sharp({ create: { width: 30, height: 20, channels: 3, background: '#665544' } }).jpeg().toBuffer();
    for (let i = 0; i < 6; i++) {
      const name = `DSCF000${i}.JPG`;
      await writeFile(join(input, name), jpeg);
      if (i < 5) {
        const metadata = Buffer.alloc(4096); metadata.writeUInt32BE(0x00051607, 0);
        await writeFile(join(input, `._${name}`), metadata);
      }
    }
    const library = new PhotoLibrary(join(root, 'cache'));
    await library.scan(input);
    assert.equal(library.entries.length, 6);
    assert.equal(library.error, null);
    await writeFile(join(input, 'actually-broken.JPG'), 'not a JPEG');
    await library.scan(input); await prepareAll(library);
    assert.equal(library.entries.filter(e => e.ready).length, 6);
    assert.equal(library.error, 'Unreadable photos skipped: 1.');
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('ambient palettes follow photo colors and survive a library restart', async () => {
  const root = await mkdtemp(join(tmpdir(), 'halo-palette-'));
  try {
    const input = join(root, 'input'); await mkdir(input);
    const pixels = Buffer.alloc(24 * 24 * 3);
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
      const color = x < 12 ? [210, 60, 30] : [30, 60, 210];
      for (let c = 0; c < 3; c++) pixels[(y * 24 + x) * 3 + c] = color[c];
    }
    await sharp(pixels, { raw: { width: 24, height: 24, channels: 3 } }).png().toFile(join(input, 'colors.png'));
    const library = new PhotoLibrary(join(root, 'cache')); await library.scan(input); await prepareAll(library);
    const palette = library.entries[0].photo.palette!;
    assert.equal(palette.length, 3);
    const channel = (color: string, c: number) => parseInt(color.slice(1 + c * 2, 3 + c * 2), 16);
    assert.ok(channel(palette[0], 0) > channel(palette[0], 2));
    assert.ok(channel(palette[1], 2) > channel(palette[1], 0));
    const restarted = new PhotoLibrary(join(root, 'cache')); await restarted.scan(input); await prepareAll(restarted);
    assert.deepEqual(restarted.entries[0].photo.palette, palette); assert.equal(restarted.error, null);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test('HEIC/HEIF, BMP, WebP, AVIF and TIFF decode to reusable JPEG caches; video files stay excluded', async () => {
  const root = await mkdtemp(join(tmpdir(), 'halo-codecs-'));
  try {
    const input = join(root, 'input'); await mkdir(input);
    const { readFile, stat, readdir } = await import('node:fs/promises');
    const sample = await readFile(new URL('./fixtures/sample.heic', import.meta.url));
    await writeFile(join(input, 'camera.HEIC'), sample);
    await writeFile(join(input, 'camera-copy.heif'), sample);
    for (const format of ['webp', 'avif', 'tiff'] as const) {
      await sharp({ create: { width: 32, height: 16, channels: 3, background: '#d06030' } }).toFormat(format).toFile(join(input, `still.${format}`));
    }
    // A small 24-bit Windows bitmap, with row padding and two contrasting pixels.
    const bmp = Buffer.alloc(62); bmp.write('BM'); bmp.writeUInt32LE(62, 2); bmp.writeUInt32LE(54, 10);
    bmp.writeUInt32LE(40, 14); bmp.writeInt32LE(2, 18); bmp.writeInt32LE(1, 22);
    bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28); bmp.writeUInt32LE(8, 34);
    bmp.set([0, 0, 255, 255, 0, 0], 54);
    await writeFile(join(input, 'bitmap.bmp'), bmp);
    await writeFile(join(input, 'later.mp4'), 'not enabled');
    await writeFile(join(input, 'later.gif'), 'not enabled');
    const library = new PhotoLibrary(join(root, 'cache')); await library.scan(input); await prepareAll(library);
    assert.equal(library.error, null); assert.equal(library.entries.length, 6);
    const heic = library.entries.find(e => e.photo.name === 'camera.HEIC')!;
    assert.ok(heic.photo.url.endsWith('.jpg'));
    const metadata = await sharp(heic.output).metadata(); assert.equal(metadata.width, 64); assert.equal(metadata.height, 32);
    assert.deepEqual(await readFile(join(input, 'camera.HEIC')), sample);
    const dates = await Promise.all(library.entries.map(async e => (await stat(e.output)).mtimeMs));
    const restarted = new PhotoLibrary(join(root, 'cache')); await restarted.scan(input); await prepareAll(restarted);
    assert.equal(restarted.error, null);
    assert.deepEqual(await Promise.all(restarted.entries.map(async e => (await stat(e.output)).mtimeMs)), dates);
    assert.ok(!(await readdir(join(root, 'cache'))).some(n => n.startsWith('.media-')));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('inventory does not decode the folder; only current/next are prepared, with the old photo retained while loading', async () => {
  const root = await mkdtemp(join(tmpdir(), 'halo-lazy-'));
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  let job: Promise<void> | undefined;
  try {
    const input = join(root, 'input'); await mkdir(input);
    const jpeg = await sharp({ create: { width: 40, height: 20, channels: 3, background: '#665544' } }).jpeg().toBuffer();
    for (let i = 0; i < 10; i++) await writeFile(join(input, `photo-${i}.jpg`), jpeg);
    const converted: string[] = []; let concurrent = 0, peak = 0;
    const library = new PhotoLibrary(join(root, 'cache'), async (file, output, cache) => {
      concurrent++; peak = Math.max(peak, concurrent); converted.push(file.split('/').pop()!);
      try { if (file.endsWith('photo-2.jpg')) await gate; await convertImage(file, output, cache); }
      finally { concurrent--; }
    });
    await library.scan(input);
    assert.equal(converted.length, 0); assert.equal(library.entries.filter(e => e.ready).length, 0);
    await library.prepareSelection(firstSlot, sequential);
    assert.deepEqual(converted, ['photo-0.jpg', 'photo-1.jpg']);
    const original = library.selection(firstSlot, sequential).current!;
    job = library.prepareSelection(firstSlot.plus({ minutes: 2 }), sequential);
    const overlapping = library.prepareSelection(firstSlot.plus({ minutes: 2 }), sequential);
    assert.equal(job, overlapping);
    assert.equal(library.selection(firstSlot.plus({ minutes: 2 }), sequential).current!.id, original.id);
    release(); await job;
    assert.equal(library.selection(firstSlot.plus({ minutes: 2 }), sequential).current!.name, 'photo-2.jpg');
    assert.deepEqual(converted, ['photo-0.jpg', 'photo-1.jpg', 'photo-2.jpg', 'photo-3.jpg']);
    assert.equal(peak, 1);
    const restarted = new PhotoLibrary(join(root, 'cache'), async () => { throw new Error('Cached images must not decode again'); });
    await restarted.scan(input); await restarted.prepareSelection(firstSlot.plus({ minutes: 2 }), sequential);
    assert.equal(restarted.error, null);
    assert.equal(restarted.selection(firstSlot.plus({ minutes: 2 }), sequential).current!.name, 'photo-2.jpg');
    // A broken upcoming file must not reshuffle the current slot when failure is discovered.
    await writeFile(join(input, 'photo-0.jpg'), 'broken'); await library.scan(input);
    await library.prepareSelection(firstSlot.plus({ minutes: 9 }), sequential);
    const stable = library.selection(firstSlot.plus({ minutes: 9 }), sequential);
    assert.equal(stable.current!.name, 'photo-9.jpg'); assert.equal(stable.next!.name, 'photo-1.jpg');
    assert.ok(library.error?.includes('1'));
  } finally { release(); await job; await rm(root, { recursive: true, force: true }); }
});
