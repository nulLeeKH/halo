import { createHash } from 'node:crypto';
import { readdir, stat, realpath, unlink, mkdir } from 'node:fs/promises';
import { resolve, join, relative } from 'node:path';
import sharp from 'sharp';
import { DateTime } from 'luxon';
import { slotAt, photoIndex } from '../shared/time.js';
import type { Photo } from '../shared/types.js';
import type { Config } from './config.js';
import { readJSON, atomicWrite } from './storage.js';
import { IMAGE_EXTENSIONS, convertImage } from './media.js';
import { issueText } from '../shared/feedback.js';
import type { FeedbackIssue } from '../shared/feedback.js';
type Palette = [string, string, string];
async function photoPalette(output: string, cache: string): Promise<Palette> {
  const saved = await readJSON<Palette>(cache);
  if (Array.isArray(saved) && saved.length === 3 && saved.every(c => /^#[0-9a-f]{6}$/i.test(c))) return saved;
  // Sample the already rotated display copy once; avoid full-screen blur on Pi 3B.
  const pixels = await sharp(output).resize(24, 24, { fit: 'fill' }).toColourspace('srgb').removeAlpha().raw().toBuffer();
  const average = (side: number): string => {
    const sums = [0, 0, 0]; let count = 0;
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
      if (side === 0 ? x >= 8 : side === 1 ? x < 16 : y < 16) continue;
      const at = (y * 24 + x) * 3;
      for (let c = 0; c < 3; c++) sums[c] += pixels[at + c];
      count++;
    }
    return '#' + sums.map(v => Math.round(v / count).toString(16).padStart(2, '0')).join('');
  };
  const palette: Palette = [average(0), average(1), average(2)];
  await atomicWrite(cache, JSON.stringify(palette)); return palette;
}
interface ImageEntry { photo: Photo; file: string; output: string; ready: boolean }
export class PhotoLibrary {
  entries: ImageEntry[] = []; issue: FeedbackIssue | null = null;
  get error(): string | null { return this.issue ? issueText(this.issue) : null; }
  private busy = false;
  private scanFailures = 0;
  private failed = new Set<string>();
  private last: ImageEntry | null = null;
  private preparing?: Promise<void>;
  private requested?: { now: DateTime; config: Config };
  constructor(readonly cacheDir: string, private readonly convert = convertImage) { sharp.cache({ memory: 24, files: 0, items: 12 }); sharp.concurrency(1); }
  async scan(directory: string): Promise<void> {
    if (this.busy) return; this.busy = true;
    try {
      const root = await realpath(directory);
      await mkdir(this.cacheDir, { recursive: true });
      const files = await readdir(root, { withFileTypes: true });
      const previous = new Map(this.entries.map(entry => [entry.photo.id, entry]));
      const next: ImageEntry[] = []; let broken = 0;
      for (const file of files.sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
        // Finder copies AppleDouble resource sidecars (._photo.JPG) to FAT volumes.
        // These are metadata, not pictures, and must not count as decode failures.
        if (file.name.startsWith('.')) continue;
        if (!file.isFile() || !IMAGE_EXTENSIONS.test(file.name)) continue;
        try {
          const path = await realpath(join(root, file.name));
          if (relative(root, path).startsWith('..')) continue;
          const info = await stat(path);
          if (info.size > 100 * 1024 ** 2) { broken++; continue; }
          const id = createHash('sha256').update(`${path}:${info.size}:${info.mtimeMs}`).digest('hex').slice(0, 24);
          const output = resolve(this.cacheDir, `${id}.jpg`);
          // Inventory only. Decoding and palette sampling happen for selected slots.
          next.push(previous.get(id) ?? { photo: { id, url: `/api/photos/${id}.jpg`, name: file.name }, file: path, output, ready: false });
        } catch { broken++; }
      }
      this.entries = next;
      this.scanFailures = broken;
      const active = new Set(next.map(e => e.photo.id));
      this.failed = new Set([...this.failed].filter(id => active.has(id)));
      if (!next.length) this.last = null;
      this.updateIssue();
      // Keep files referenced by the last scan. A short grace period protects a fading image.
      const keep = new Set([...next, ...(this.last ? [this.last] : [])].flatMap(e => [`${e.photo.id}.jpg`, `${e.photo.id}.palette-v1.json`]));
      for (const name of await readdir(this.cacheDir)) if (/^[a-f0-9]{24}\.(jpg|palette-v1\.json)$/.test(name) && !keep.has(name)) {
        const path = join(this.cacheDir, name); const info = await stat(path);
        if (Date.now() - info.mtimeMs > 3600_000) await unlink(path).catch(() => {});
      }
    } catch { this.entries = []; this.last = null; this.issue = { code: 'photos_directory' }; }
    finally { this.busy = false; }
  }
  private updateIssue(): void {
    const count = this.scanFailures + this.failed.size;
    this.issue = count ? { code: 'photos_skipped', values: { count } } : null;
  }
  private entryAt(start: DateTime, config: Config): ImageEntry | undefined {
    const entries = this.entries;
    const availableFrom = (index: number): ImageEntry | undefined => {
      for (let offset = 0; offset < entries.length; offset++) {
        const entry = entries[(index + offset) % entries.length];
        if (!this.failed.has(entry.photo.id)) return entry;
      }
      return undefined;
    };
    const iv = config.background.interval;
    if (config.background.order === 'sequential') {
      const epoch = DateTime.fromISO('1970-01-01', { zone: start.zone });
      const ordinal = iv.unit === 'month' ? Math.floor(start.diff(epoch, 'months').months / iv.every)
        : iv.unit === 'day' ? Math.round(start.diff(epoch, 'days').days / iv.every)
        : Math.floor(start.toSeconds() / ({ second: 1, minute: 60, hour: 3600 }[iv.unit] * iv.every));
      return availableFrom(photoIndex(ordinal, entries.length, config.background.seed, true));
    }
    return availableFrom(photoIndex(start.toSeconds(), entries.length, config.background.seed));
  }
  prepareSelection(now: DateTime, config: Config): Promise<void> {
    this.requested = { now, config };
    // One decoder at a time, even when clock ticks or API requests overlap.
    if (!this.preparing) this.preparing = this.prepareRequested().finally(() => { this.preparing = undefined; });
    return this.preparing;
  }
  private async prepareRequested(): Promise<void> {
    while (this.requested) {
      const { now, config } = this.requested; this.requested = undefined;
      const slot = slotAt(now, config.background.interval);
      for (const start of [slot.start, slot.end]) {
        let entry: ImageEntry | undefined;
        while ((entry = this.entryAt(start, config)) && !entry.ready) {
          try {
            if (!(await stat(entry.output).catch(() => null))) await this.convert(entry.file, entry.output, this.cacheDir);
            entry.photo.palette = await photoPalette(entry.output, resolve(this.cacheDir, `${entry.photo.id}.palette-v1.json`)).catch(() => undefined);
            entry.ready = true;
          } catch {
            // A failed candidate is skipped; unchanged failures are not retried every tick.
            if (this.entries.some(e => e.photo.id === entry!.photo.id)) { this.failed.add(entry.photo.id); this.updateIssue(); }
            else break;
          }
        }
        // A new slot/configuration takes priority over preloading an obsolete next slot.
        if (this.requested) break;
      }
    }
  }
  selection(now: DateTime, config: Config): { current: Photo | null; next: Photo | null; changesAt: string } {
    const slot = slotAt(now, config.background.interval);
    const current = this.entryAt(slot.start, config), next = this.entryAt(slot.end, config);
    if (current?.ready) this.last = current;
    return { current: this.last?.photo ?? null, next: next?.ready ? next.photo : null, changesAt: slot.end.toISO()! };
  }
  file(id: string): string | null {
    return [...this.entries, ...(this.last ? [this.last] : [])].find(e => e.photo.id === id && e.ready)?.output ?? null;
  }
}
