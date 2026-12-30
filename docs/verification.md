# Verification

Status as of November 15, 2026. Version remains `0.1.0`. An earlier Pi 3 Model B image has booted on real hardware. Each rebuilt image and the new updater still require hardware verification.

## Automated checks

| Check | Scope |
| --- | --- |
| Svelte / TypeScript | No errors or warnings |
| Core and server tests | 33 checks covering shared defaults/feedback, snapshot validation, configuration, reproducible slots, ICS expansion, caching, photos, responsive configuration reloads and installation-script syntax |
| Weather regression | Rain/snow/mixed labels follow daily precipitation totals, invalid probabilities are rejected, and current temperature remains independent of the daily minimum/maximum, including negative temperatures |
| Update tests | Manifest validation, payload checksums, trusted release-asset paths, app activation, health-check rollback and interrupted-update recovery |
| Chrome browser tests | Landscape, portrait, rotation, configuration errors, long event text, 30-day agenda search, photo fades and local API outages |
| App build | Compiled client and server; browser JavaScript is approximately 47 KB gzipped |
| SD image inputs | Official OS checksum, Linux ARM64 Node/Sharp binaries, font package checksums and dependencies |
| SD image output | Offline payload readback, ext4 checks, MBR/PARTUUID alignment, service files, compression and release checksum |

Integration checks retrieved Open-Meteo weather and the Google public holiday calendars of South Korea, the United States, Japan and Germany.

## Confirmed behavior

- Invalid YAML identifies fields without exposing Wi-Fi passwords or subscription URLs.
- Photo slots reproduce across restarts for an unchanged photo list and handle timezone/DST/calendar-month boundaries.
- ICS recurrence, excluded dates, moved instances, floating times, all-day exclusive end dates, cancellations and overnight events are covered.
- Events disappear at their end time. The next-agenda search includes day 30 and excludes day 31.
- Subscription events do not turn an entire date into a public holiday.
- HEIC/HEIF and BMP decode through native fallback tools on demand into reusable JPEG caches. Inventory scans do not decode files; only current/next selections are prepared, one decoder runs at a time, and the previous photo stays visible during preparation. A synthetic codec fixture and the supplied 33-photo folder (including six HEIC images) passed on macOS. ARM64 binaries are packaged and checksum-verified, but still require device validation. GIF animation and video playback remain excluded.
- Photos support EXIF orientation, a single file, an empty folder, damaged files and directory changes. Mac resource sidecars and other hidden files are ignored without a read-failure warning. Ambient palettes reflect image colors and survive a library restart.
- Weather and original ICS data survive offline restarts. Slow network requests do not block local configuration reloads or photo scans.
- Landscape event rows are 54 pixels high at 1920x1080, with time/title above a smaller full-width address and spacing between the two lines. Long titles and locations scroll separately. Ambient margins can be disabled and disappear in cover mode.
- Portrait retains clock/date/weather, with today spanning the width and the next agenda beside the month below. Both agendas follow the configured event limits in either orientation.
- Photo transitions preload the next file and preserve the last good photo if a new file cannot load.
- App update tests preserve sample user configuration and photos while activating or rolling back an application directory.
- Holidays follow the locale's country unless `calendar.holidays.country` is set.
- The kiosk suppresses Chromium translation UI and hides the pointer.

Screenshots in `release/previews` use synthetic schedules and a sample landscape illustration. They contain no personal photos or calendar data.

## Remaining hardware checks

Image assembly runs on macOS without a VM, container or ARM emulation. Native Linux pi-gen was not executed. Local tests do not establish that a newly rebuilt image or OTA recovery works on actual hardware.

- Boot the latest image from a freshly flashed card.
- Verify HDMI, all four rotations, Wayland/GPU behavior, the invisible cursor and absence of browser prompts.
- Check PC editing from both Windows and macOS.
- Verify Wi-Fi, offline startup/reboot and systemd/watchdog recovery.
- Run high-resolution photos for at least 72 hours while measuring memory, CPU and temperature.
- Publish update assets to GitHub and test a complete OTA cycle, a mismatched checksum, connectivity loss, failed health checks and interrupted activation on a spare card.
- Test private Google, iCloud and school subscription URLs.
- Compare holiday data with official announcements, including temporary holidays and unpublished future years.

This is a test image and development release kit. See the hardware checklist in [Raspberry Pi setup](raspberry-pi.md) before declaring the appliance ready for public distribution.
