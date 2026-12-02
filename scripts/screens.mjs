// Usage: node scripts/screens.mjs --update  (review and commit the baselines)
//        node scripts/screens.mjs           (fail if more than 0.5% differs)
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const result = spawnSync('bun', [
  fileURLToPath(new URL('./visual-screens.ts', import.meta.url)),
  ...process.argv.slice(2)
], { stdio: 'inherit', env: process.env });
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
