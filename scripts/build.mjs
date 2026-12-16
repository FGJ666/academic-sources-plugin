import { build } from 'esbuild';
import { copyFileSync, mkdirSync, existsSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const outdir = resolve('dist');
const srcDir = resolve('src');
const assetsDir = join(outdir, 'assets');

// Catalog rule: dist root may contain ONLY manifest.json + declared entries.
// Everything else (source maps, license) ships under assets/, which the
// catalog installer copies too, and is also skipped by local installs.
function relocateMap(bundleName) {
  const bundle = join(outdir, bundleName);
  const mapName = bundleName + '.map';
  const map = join(outdir, mapName);
  if (!existsSync(map)) return;
  mkdirSync(assetsDir, { recursive: true });
  rmSync(join(assetsDir, mapName), { force: true });
  copyFileSync(map, join(assetsDir, mapName));
  rmSync(map);
  const text = readFileSync(bundle, 'utf8');
  const rewritten = text.replace(
    new RegExp(`//# sourceMappingURL=${mapName.replace('.', '\\.')}\\s*$`),
    `//# sourceMappingURL=assets/${mapName}`
  );
  if (rewritten === text) throw new Error(`sourceMappingURL comment not found in ${bundleName}`);
  writeFileSync(bundle, rewritten);
}

async function buildPlugin() {
  // Clean only the generated dist/, never sibling data/workspace content.
  if (existsSync(outdir)) {
    const fs = await import('node:fs/promises');
    const stat = await fs.lstat(outdir);
    if (stat.isSymbolicLink()) throw new Error('Refusing symlinked dist/');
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
  });

  relocateMap('main.js');
  relocateMap('backend.cjs');

  // Copy manifest.json
  copyFileSync(resolve('manifest.json'), join(outdir, 'manifest.json'));

  // Copy styles.css if exists
  const stylesPath = resolve('src/styles.css');
  if (existsSync(stylesPath)) {
    copyFileSync(stylesPath, join(outdir, 'styles.css'));
  }

  // Ship the license with the package (payload belongs under assets/).
  const licensePath = resolve('LICENSE');
  if (existsSync(licensePath)) {
    mkdirSync(assetsDir, { recursive: true });
    copyFileSync(licensePath, join(assetsDir, 'LICENSE'));
  }

  console.log('Built Academic Sources plugin into', outdir);
}

buildPlugin().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
