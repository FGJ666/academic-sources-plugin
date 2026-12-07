import { build } from 'esbuild';
import { copyFileSync, mkdirSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const outdir = resolve('dist');
const srcDir = resolve('src');

async function buildPlugin() {
  // Clean dist
  if (existsSync(outdir)) {
    const fs = await import('node:fs/promises');
    await fs.rm(outdir, { recursive: true, force: true });
  }
  mkdirSync(outdir, { recursive: true });
  
  // Build main.ts (frontend) - ES module for browser
  await build({
    entryPoints: [join(srcDir, 'main.ts')],
    bundle: true,
    platform: 'browser',
    format: 'esm',
    target: 'ES2022',
    outfile: join(outdir, 'main.js'),
    sourcemap: true,
    external: [],
  });
  
  // Build backend.ts (Node) - CommonJS
  await build({
    entryPoints: [join(srcDir, 'backend.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    outfile: join(outdir, 'backend.cjs'),
    sourcemap: true,
    external: [],
    banner: { js: 'import { createRequire } from "module"; const require = createRequire(import.meta.url);' },
  });
  
  // Copy manifest.json
  copyFileSync(resolve('manifest.json'), join(outdir, 'manifest.json'));
  
  // Copy styles.css if exists
  const stylesPath = resolve('src/styles.css');
  if (existsSync(stylesPath)) {
    copyFileSync(stylesPath, join(outdir, 'styles.css'));
  }
  
  console.log('Built Academic Sources plugin into', outdir);
}

buildPlugin().catch(() => process.exit(1));