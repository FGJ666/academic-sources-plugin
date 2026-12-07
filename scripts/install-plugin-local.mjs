import { copyFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const pluginId = 'academic-sources';
const pluginsDir = process.argv[2];

if (!pluginsDir) {
  console.error('Usage: node scripts/install-plugin-local.mjs <plugins-directory>');
  process.exit(1);
}

const distDir = resolve('dist');
const targetDir = join(pluginsDir, pluginId, 'dist');

if (!existsSync(distDir)) {
  console.error('dist/ not found. Run "npm run build" first.');
  process.exit(1);
}

if (existsSync(targetDir)) {
  rmSync(targetDir, { recursive: true, force: true });
}

mkdirSync(targetDir, { recursive: true });

// Copy all files from dist/
const fs = await import('node:fs/promises');
const files = await fs.readdir(distDir);
for (const file of files) {
  if (file === 'node_modules' || file === '__pycache__') continue;
  const src = join(distDir, file);
  const dest = join(targetDir, file);
  const stat = await fs.stat(src);
  if (stat.isDirectory()) {
    await fs.cp(src, dest, { recursive: true });
  } else {
    copyFileSync(src, dest);
  }
}

console.log(`Installed ${pluginId} to ${targetDir}`);