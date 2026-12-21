import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const script = fileURLToPath(new URL('./extract-rmp.py', import.meta.url));
const run = spawnSync('python3', [script], { stdio: 'inherit' });
if (run.error) throw run.error;
process.exit(run.status ?? 1);
