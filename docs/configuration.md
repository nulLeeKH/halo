# Configuration

`data/config.example.yaml` lists the settings. Copy it to `data/config.yaml` for development. On the SD image, edit `HALO/config.yaml` on the PC-visible `bootfs` volume. The app reloads settings and identifies invalid fields on screen. Wi-Fi and OS timezone settings apply at boot.

All user-facing feedback uses a shared message catalog. Recoverable connection/data issues stay in the existing footer status area; configuration errors use the existing field-by-field overlay. Configuration errors take priority to avoid duplicate alerts. Notices clear automatically when the underlying issue is resolved. Feedback follows the selected UI locale and never includes rejected passwords or subscription URLs. Malformed cached or API snapshots cannot replace the last usable screen.

## Photos

`background.directory` is relative to the data directory. The default `photos` maps to `bootfs/HALO/photos` on a PC and `/boot/firmware/HALO/photos` on the Pi. An absolute path to external storage is also accepted; configure mounting separately.

JPEG, PNG, WebP, AVIF, TIFF, BMP and HEIC/HEIF still images are supported. The SD image bundles a HEIF conversion tool and uses the OS HEVC decoder plugin; FFmpeg provides fallback decoding for formats such as BMP. Folder scans read filenames and file metadata only. The selected current photo is decoded on demand, followed by at most one upcoming photo; the folder is not decoded at boot. Display copies are cached as JPEG and reused after reboot. The previous photo stays visible while a new selection is being prepared. No manual HEIC conversion is required. GIF animation and video playback are not enabled. Files larger than 100 MiB or 100 million pixels are skipped. Subdirectories, hidden files and Mac sidecars such as `._photo.JPG` are ignored. Display copies are resized to a maximum of 1920 pixels on their longest edge; originals remain unchanged.

```yaml
background:
  directory: photos
  order: shuffle
  seed: halo
  interval:
    unit: hour
    every: 6
  fade_seconds: 2
  fit: contain
  ambient: palette
  ambient_strength: 0.7
  dim_opacity: 0.15
  scan_seconds: 30
```

| Unit | Allowed intervals | Alignment |
| --- | --- | --- |
| second / minute | 1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30, 60 | Minute / hour boundaries |
| hour | 1, 2, 3, 4, 6, 8, 12, 24 | Local midnight |
| day | Integers from 1 to 366 | Midnight on January 1, 1970 in the configured timezone |
| month | 1, 2, 3, 4, 6, 12 | January 1 of each year |

Slots are aligned in the configured timezone and then converted to Unix timestamps. Months are calendar months, not fixed durations. A daylight-saving transition may make a day 23 or 25 hours long. `shuffle` draws independently using the seed and slot start time; repeated photos are expected. `sequential` follows sorted filenames. The older `interval_seconds: 300` syntax is still accepted.

A read-failure notice remains while subsequent scans still find unreadable files. Remove or repair them to clear it on the next scan. The default scan interval is 30 seconds; the screen polls status roughly every 10 seconds.

One photo stays visible. An empty folder uses the fallback background. `contain` preserves the entire composition and centers the photo with equal margins; `cover` fills the display and may crop it. The information layout always uses the full display.

`background.ambient: palette` fills contain margins with a gradient sampled from the current photo. It is enabled by default. Set `ambient: off` for the solid background. `ambient_strength` controls gradient opacity from 0 (solid dark margins) to 1 (full palette color), and defaults to 0.7. The gradient uses photo colors across the full margin, with saturation and brightness enhanced for visibility. This enhancement affects only the ambient gradient, not the photo. Dimming still applies to the whole background. Colors are sampled once from the resized, rotated image and cached. Photo and gradient fade together without a full-screen blur filter. `cover` has no margins and does not show the gradient.

## Calendars

```yaml
calendar:
  week_start: sunday
  refresh_minutes: 15
  today_limit: 3
  tomorrow_limit: 3
  sources:
    - name: Personal
      url: "https://example.com/private.ics"
      color: "#8AB4F8"
```

Event times and titles appear on the first line. A smaller address line spans the event width below, with a pin icon; long addresses scroll without increasing event height. Address text is currently preserved from the ICS feed. UI locale does not translate address strings.

Each `sources` entry needs a unique name, a read-only ICS subscription URL and an optional six-digit hex color. A calendar sharing webpage is not an ICS feed. Multiple feeds are supported; account login and event editing are not included.

Both orientations follow `today_limit` and `tomorrow_limit` (three events each by default). It checks tomorrow first, then searches through day 30 inclusive. Today remains visible even when empty. Timed events disappear at their end time.

Recurrence, excluded dates, moved occurrences, all-day events, overnight events and timezones are handled. All-day end dates are exclusive, as specified by ICS. Floating times use `X-WR-TIMEZONE` or the HALO timezone. Timed events with identical start/end times are normalized to one minute.

Treat subscription URLs like passwords. Wi-Fi passwords and subscription URLs are omitted from the screen API. Cached calendars can contain private information; erase the card before transferring it to someone else.

## Weather and holidays

Open-Meteo refreshes every 15 minutes by default and needs latitude and longitude. The large temperature uses `current.temperature_2m`; the smaller low/high values use the daily forecast. The displayed percentage remains the maximum hourly precipitation probability across the entire local calendar day, including elapsed hours. It is not the probability of rain over the remaining day. Daily snow totals switch the label to snow; combined rain and snow totals use a mixed label. This percentage is still the overall precipitation probability, not a separate snow-only probability. Weather attribution and license links appear at the bottom left. Review the provider's current terms before commercial distribution.

Public holidays follow the country of the `locale` (`ko-KR` shows South Korea, `en-US` the United States). Set `calendar.holidays.country` to a two-letter country code to choose another country, for example when the UI is in English but you live in Korea.

```yaml
calendar:
  holidays:
    country: KR       # optional; defaults to the locale's country
    refresh_hours: 24
```

When online, HALO downloads the country's Google public holiday calendar after boot and every `refresh_hours`. Only nationwide days off are shown in red; observances (such as Parents' Day) and regional holidays are left out. Names follow the UI language. The last download is kept on the device.

When offline, or for a year the download does not cover, holidays are calculated on the device with [date-holidays](https://github.com/commenthol/date-holidays). The calculation follows each country's rules but cannot know one-off days such as temporary holidays or election days; those appear once the device downloads the online calendar again. Countries without a Google calendar use the calculation only. A footer notice appears while the download keeps failing.

## Display and paths

`display.rotation` accepts 0, 90, 180 or 270 degrees clockwise for the rendered content. For a monitor physically turned 90 degrees clockwise, use 270 to compensate. Automatic layout uses dimensions after rotation. Set `display.layout` to `landscape` or `portrait` to override it.

`locale` supports `ko-KR` and `en-US`. The default is `en-US`. It also sets the default holiday country. `timezone` takes an IANA name such as `Asia/Seoul` and defaults to `UTC`, so set it to your own timezone.

| Environment variable | Default | Purpose |
| --- | --- | --- |
| HALO_DATA_DIR | data in the working directory | Configuration and original photos |
| HALO_CONFIG | config.yaml in the data directory | Override the configuration path |
| HALO_CACHE_DIR | .runtime in the working directory | Received data and resized photos |
| HALO_FFMPEG | ffmpeg | Override the still-image fallback executable |
| HALO_FFPROBE | ffprobe | Override the still-image dimension probe |
| HALO_HEIF_DECODER | bundled ARM64 heif-convert on Pi, otherwise heif-convert | Override the HEIF decoder executable |
| HALO_PORT | 8787 | Loopback-only HTTP port |

Pi services use `/boot/firmware/HALO` for user data and `/var/lib/halo` for cache. Keep the development server private. Image services, the browser and health checks use port 8787.
