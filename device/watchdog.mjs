import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
const stateFile = '/run/halo-watchdog.json';
let state = { failures: 0, lastRestart: 0 };
try { state = JSON.parse(readFileSync(stateFile, 'utf8')); } catch { /* First check. */ }
const restart = service => spawnSync('systemctl', ['restart', service], { stdio: 'ignore', timeout: 12000 });
try {
  const response = await fetch('http://127.0.0.1:8787/api/health', { signal: AbortSignal.timeout(5000) });
  if (!response.ok) throw new Error();
  const health = await response.json(); state.failures = 0;
  if (health.heartbeatAgeSeconds > 120 && Date.now() - state.lastRestart > 180000) { restart('halo-kiosk.service'); state.lastRestart = Date.now(); }
} catch {
  state.failures++;
  if (state.failures >= 2 && Date.now() - state.lastRestart > 180000) { restart('halo.service'); state.lastRestart = Date.now(); state.failures = 0; }
}
writeFileSync(stateFile, JSON.stringify(state), { mode: 0o600 });
