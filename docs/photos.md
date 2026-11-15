# Photos

Photos live on the SD card in `HALO/photos`, on the `bootfs` volume that Windows and macOS can open. There is no upload page or network share: to change photos, take the card out, edit the folder on a computer and put it back.

## Add, replace or remove

1. Power off the frame and take out the SD card.
2. On a computer, open the `bootfs` volume and the `HALO/photos` folder.
3. Copy photos in, or delete the ones you no longer want.
4. Eject the card safely, put it back and power on.

HALO rescans the folder every `background.scan_seconds` (30 by default), so changes also appear without a restart when the folder is edited in place, such as during development.

- Formats: JPEG, PNG, WebP, AVIF, TIFF, BMP and HEIC/HEIF still images. iPhone HEIC photos work without converting them first.
- Skipped: files over 100 MiB or 100 million pixels, subfolders, hidden files and macOS `._` files. GIF animation and video are not played.
- Space: the `bootfs` volume is 4 GiB, minus the boot files.
- Originals are never changed. HALO keeps resized copies (at most 1920 pixels on the longest edge) on the card's Linux partition and reuses them after a restart.

Unreadable files are skipped and a footer notice stays until they are removed or replaced. An empty folder shows a plain background.

## How photos are shown

These settings live under `background` in `HALO/config.yaml`; see [configuration](configuration.md#photos) for every option.

| Setting | What it does |
| --- | --- |
| `interval` | How often the photo changes, for example every 5 minutes or every 6 hours |
| `order` | `shuffle` (random, repeats possible) or `sequential` (by file name) |
| `fit` | `contain` shows the whole photo; `cover` fills the screen and may crop |
| `ambient` | Fills `contain` margins with colors from the photo, or `off` for a plain background |
| `dim_opacity` | Darkens the photo so the text stays readable |

## Keeping photos safe

App updates never touch `HALO/photos` or `HALO/config.yaml`. Flashing a new SD image erases the whole card, photos included, so copy the `HALO` folder somewhere else first. See [updates](updates.md).
