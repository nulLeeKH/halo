import { recoverInterrupted } from './update-core.mjs';
if (process.platform !== 'linux' || process.getuid?.() !== 0) throw new Error('Recovery requires the HALO Linux device');
await recoverInterrupted();
