# Online and offline

HALO is built to keep running without internet. Startup never waits for a connection, and everything it has received is kept on the device and survives restarts. Wi-Fi (set in `HALO/config.yaml`) reconnects on its own.

| | Online | Offline |
| --- | --- | --- |
| Photos | Shown from the card | Same; photos never need a network |
| Clock | Set from internet time | Keeps running. Most Raspberry Pi models have no battery-backed clock, so after a power cut it can be wrong until the device connects again |
| Weather | Refreshed every `weather.refresh_minutes` (15 by default) | The last received weather stays on screen, with a notice in the footer |
| Calendars | Each ICS feed refreshed every `calendar.refresh_minutes` (15 by default) | The last received events stay on screen, with a notice in the footer |
| Public holidays | The country's Google holiday calendar, refreshed every `calendar.holidays.refresh_hours` (24 by default) | The last download is used; years it does not cover are calculated on the device. Calculated holidays cannot include one-off days such as temporary holidays or election days |
| App updates | Checked a few minutes after boot, then roughly daily (only when enabled) | Skipped and tried again at the next check |
| Settings | Read from the card | Same |

Notices clear by themselves once the data is received again. Nothing on screen goes blank because of a lost connection: if new data cannot be received or is invalid, the last good data stays.

A device that has never been online shows photos, the clock and calculated holidays, but no weather or calendar events until it first connects.
