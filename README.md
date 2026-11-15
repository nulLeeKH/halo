# HALO

**Home Agenda & Life Overview.** A photo frame for Raspberry Pi that also shows the time, weather and your calendar. It runs entirely on the device: no account, no cloud service, no separate dashboard server.

<p align="center">
  <img src="docs/images/landscape.jpg" alt="HALO in landscape: a photo with the clock and weather on top, today's and tomorrow's events and the month calendar below" height="300">
  <img src="docs/images/portrait.jpg" alt="HALO in portrait: the same information stacked under the photo" height="300">
</p>

- Rotating photos from a folder, with fades and colors from the photo filling the margins
- Today, the next scheduled day and the month, from any number of read-only ICS calendars
- Current weather from Open-Meteo, and public holidays for your country
- Korean and English UI, landscape or portrait
- Keeps working offline with the last received data; see [online and offline](docs/online-offline.md)

## Install on a Raspberry Pi

Runs on any 64-bit Raspberry Pi (3, 3+, 4, 400, 5, Zero 2 W) with an HDMI screen and a 16 GB or larger SD card. It has been tested on a Raspberry Pi 3 Model B with 1 GB RAM; other models use the same image but are not yet tested.

1. Download the SD card image (`halo-<version>-arm64.img.xz`) from [Releases](https://github.com/nulLeeKH/halo/releases).
2. Flash it with Raspberry Pi Imager or balenaEtcher. This erases the card.
3. Open the `bootfs` volume on your computer. Edit `HALO/config.yaml` and copy photos into `HALO/photos`.
4. Eject the card, put it in the Pi and power on.

The first boot sets itself up without a network or a login screen. To change settings or photos later, edit the same folder on the card: see [photos](docs/photos.md) and [configuration](docs/configuration.md). App updates over the internet keep your settings and photos; see [updates](docs/updates.md).

## Run on a computer

Requires Node.js 24. For BMP and HEIC/HEIF photos, also install `ffmpeg` and `heif-convert`.

```sh
npm ci
cp data/config.example.yaml data/config.yaml
npm run dev          # http://127.0.0.1:5173
```

Put photos in `data/photos` and edit `data/config.yaml`; changes reload automatically.

```sh
npm run check        # type checks
npm test
npm run test:browser # Playwright
npm run build
npm start            # http://127.0.0.1:8787
```

## Documentation

- [Photos](docs/photos.md): adding, removing and showing photos
- [Online and offline](docs/online-offline.md): what works without internet
- [Updates and your settings](docs/updates.md): OTA updates, what is kept, publishing a release
- [Configuration](docs/configuration.md): every option, including calendars, weather and holidays
- [Raspberry Pi and image builds](docs/raspberry-pi.md)
- [Verification](docs/verification.md): what has been tested on hardware

## Credits

Weather data by [Open-Meteo](https://open-meteo.com) (CC BY 4.0). Public holidays come from Google Calendar's holiday calendars, with an offline fallback calculated by [date-holidays](https://github.com/commenthol/date-holidays) (CC BY-SA 3.0 data). Details and other licenses are in [NOTICE](assets/NOTICE.txt).

## License

HALO is released under the [MIT License](LICENSE). Bundled data and tools keep their own licenses; see [NOTICE](assets/NOTICE.txt).

Built by [BURGESS1977™](https://studio.nulleekh.com)
