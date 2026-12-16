// Build the release ZIP from dist/ with the catalog-required layout and name.
// Zip name = "<manifest.id>-<manifest.version>.zip" (read from the BUILT manifest,
// never hardcoded). Removes any stale archive first so `zip -r` cannot merge
// old entries into a fresh package. Prints "ZIP_PATH=<path>" for CI plumbing.
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const distDir = resolve('dist');
const manifestPath = join(distDir, 'manifest.json');
if (!existsSync(manifestPath)) {
  console.error('dist/manifest.json not found. Run "npm run build" first.');
  process.exit(1);
}
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
if (typeof manifest.id !== 'string' || typeof manifest.version !== 'string') {
  console.error('Manifest is missing id/version.');
  process.exit(1);
}
const zipName = `${manifest.id}-${manifest.version}.zip`;
const zipPath = resolve(zipName);
rmSync(zipPath, { force: true });

const result = spawnSync('zip', ['-r', '-X', zipPath, '.'], {
  cwd: distDir,
  stdio: 'inherit',
});
if (result.status !== 0) process.exit(result.status ?? 1);
console.log(`ZIP_PATH=${zipName}`);
