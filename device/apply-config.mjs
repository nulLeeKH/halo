import { readFileSync, writeFileSync, mkdirSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { parseConfig } from '../dist/server/config.js';
const data = process.env.HALO_DATA_DIR || '/boot/firmware/HALO';
function run(command, args) { return spawnSync(command, args, { stdio: 'ignore', timeout: 15000 }).status === 0; }
try {
  const result = parseConfig(readFileSync(join(data, 'config.yaml'), 'utf8'));
  if (result.errors.length) { console.log('HALO: configuration needs correction; see the display.'); process.exit(0); }
  const c = result.config;
  run('timedatectl', ['set-timezone', c.timezone]); run('timedatectl', ['set-ntp', 'true']);
  if (c.wifi.ssid) {
    run('raspi-config', ['nonint', 'do_wifi_country', c.wifi.country]);
    run('rfkill', ['unblock', 'wifi']);
    const escape = v => v.replaceAll('\\', '\\\\').replaceAll(' ', '\\s');
    let profile = `[connection]\nid=HALO\ntype=wifi\nautoconnect=true\nautoconnect-priority=100\n\n[wifi]\nmode=infrastructure\nssid=${escape(c.wifi.ssid)}\n`;
    if (c.wifi.password) profile += `\n[wifi-security]\nkey-mgmt=wpa-psk\npsk=${escape(c.wifi.password)}\n`;
    profile += '\n[ipv4]\nmethod=auto\n\n[ipv6]\nmethod=auto\n';
    const directory = '/etc/NetworkManager/system-connections'; mkdirSync(directory, { recursive: true });
    const file = join(directory, 'halo.nmconnection'); writeFileSync(file, profile, { mode: 0o600 }); chmodSync(file, 0o600);
    if (!run('nmcli', ['connection', 'load', file])) console.log('HALO: unable to apply wifi settings.');
    // NetworkManager reconnects in the background; display startup never waits for Internet.
    run('nmcli', ['--wait', '0', 'connection', 'up', 'HALO']);
  }
} catch { console.log('HALO: settings unavailable; starting the display with an error message.'); }
