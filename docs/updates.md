# Updates and your settings

## What is kept

Your settings and photos are in the `HALO` folder on the `bootfs` volume: `HALO/config.yaml` and `HALO/photos`. How each kind of update treats them:

| | App update (OTA) | New SD image |
| --- | --- | --- |
| `HALO/config.yaml`, `HALO/photos` | Kept | Erased: copy the `HALO` folder first, then copy it back after flashing |
| Wi-Fi connection | Kept | Re-created from `config.yaml` at first boot |
| Received weather, calendars, holidays and resized photos | Kept | Erased, then received or rebuilt again |
| App | Replaced | Replaced |
| Operating system, Node.js, kernel | Not updated | Replaced |

## App updates over the internet (OTA)

Updates are off by default. To turn them on, set in `HALO/config.yaml`:

```yaml
updates:
  enabled: true
  repository: nulLeeKH/halo
```

The frame then checks 5 to 10 minutes after boot and roughly once a day. It installs the latest published, non-prerelease GitHub Release of that repository. Private repositories are not supported.

HALO trusts the GitHub repository it is set to: releases are downloaded only from that repository's GitHub Release URLs over HTTPS. Before anything changes, the download must match the size and SHA-256 checksum listed in the release, and the archive must unpack only inside the app folder. Only then is the display stopped and the app replaced. If the new version does not start and show the screen correctly, the previous version is restored. An update interrupted by a power cut is rolled back at the next boot. The previous version is kept until the next update.

Offline frames skip the check and try again later. A failed or rejected update leaves the current version running.

## Changing settings

Edit `HALO/config.yaml` on the card from a computer (see [configuration](configuration.md) for every option), then put the card back. If the file has a mistake, the screen lists the affected fields and HALO keeps using the last valid settings. Wi-Fi and timezone changes are applied at boot.

## For the publisher: preparing a release

Anyone who can publish releases in the configured repository can update every frame that follows it, so protect that GitHub account with two-factor authentication. Turning on immutable releases in the repository settings also stops published release files from being replaced later.

A release must contain these exact assets:

- `halo-update-arm64.tar.gz`: built app and Linux ARM64 Node dependencies.
- `halo-update.json`: target, runtime major, version, timestamp, size and SHA-256 of the archive.

```sh
npm run check
npm test
npm run build
python3 scripts/package-update.py
```

Prepare Linux ARM64 production dependencies under `image/work/runtime` before packaging, as for an SD image. The manual `Build app update` GitHub Actions workflow produces the same two files as a build artifact; it does not publish a release.

Upload both files to a published release and mark it as the latest. Build timestamps and archive hashes identify rebuilds even when the version stays `0.1.0`.
