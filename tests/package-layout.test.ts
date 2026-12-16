// Catalog compliance regression test: builds dist/, packages the release ZIP and
// asserts the Community-catalog packaging contract (manifest identity/limits,
// root-entry hygiene, assets/ payload placement, archive layout and size limits).
// Guards against regressions like stray sourcemaps at the package root, which the
// catalog installer would copy as loose files.
import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';

const repoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const distDir = join(repoRoot, 'dist');
const MIB = 1024 * 1024;

interface BuiltPackage {
  manifest: Record<string, string | number>;
  rootFiles: string[];
  assetFiles: string[];
  zipName: string;
  zipEntries: string[];
  zipBytes: number;
}

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = lstatSync(p);
    if (st.isSymbolicLink()) throw new Error(`symlink in dist: ${p}`);
    if (st.isDirectory()) out.push(...walkFiles(p));
    else out.push(p);
  }
  return out;
}

let pkg: BuiltPackage;

beforeAll(() => {
  const build = spawnSync('node', ['scripts/build.mjs'], { cwd: repoRoot, encoding: 'utf8' });
  expect(build.status, `build failed: ${build.stderr}`).toBe(0);
  const zip = spawnSync('node', ['scripts/package-zip.mjs'], { cwd: repoRoot, encoding: 'utf8' });
  expect(zip.status, `package-zip failed: ${zip.stderr}`).toBe(0);

  const manifest = JSON.parse(readFileSync(join(distDir, 'manifest.json'), 'utf8'));
  const rootFiles = readdirSync(distDir).filter((name) => name !== 'assets');
  const assetFiles = existsSync(join(distDir, 'assets'))
    ? readdirSync(join(distDir, 'assets'))
    : [];
  const zipName = `${manifest.id}-${manifest.version}.zip`;
  const zipPath = join(repoRoot, zipName);
  expect(existsSync(zipPath), `missing ${zipName}`).toBe(true);
  const listed = spawnSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' });
  expect(listed.status, listed.stderr).toBe(0);
  const zipEntries = listed.stdout.split('\n').filter((line) => line && !line.endsWith('/'));
  pkg = {
    manifest,
    rootFiles,
    assetFiles,
    zipName,
    zipEntries,
    zipBytes: statSync(zipPath).size,
  };
}, 180_000);

describe('manifest identity and limits', () => {
  it('uses apiVersion 1 and a lowercase-hyphen id (<=80 chars)', () => {
    expect(pkg.manifest.apiVersion).toBe(1);
    expect(String(pkg.manifest.id)).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    expect(String(pkg.manifest.id).length).toBeLessThanOrEqual(80);
  });

  it('declares plain x.y.z version and minAppVersion without leading zeroes', () => {
    const semver = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
    expect(String(pkg.manifest.version)).toMatch(semver);
    expect(String(pkg.manifest.minAppVersion)).toMatch(semver);
  });

  it('keeps name nonblank (<=128) and description <=512 when present', () => {
    const name = String(pkg.manifest.name ?? '');
    expect(name.trim().length).toBeGreaterThan(0);
    expect(name.length).toBeLessThanOrEqual(128);
    if (pkg.manifest.description !== undefined) {
      expect(String(pkg.manifest.description).length).toBeLessThanOrEqual(512);
    }
    if (pkg.manifest.icon !== undefined) {
      // Lucide name: lowercase kebab ASCII, up to 64 chars (0.9.0+).
      expect(String(pkg.manifest.icon)).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(String(pkg.manifest.icon).length).toBeLessThanOrEqual(64);
    }
  });

  it('declares root-level entry files that exist and are nonempty', () => {
    const declared: Array<[string, string]> = [];
    if (pkg.manifest.main) declared.push(['main', '.js']);
    if (pkg.manifest.backend) declared.push(['backend', '.cjs']);
    if (pkg.manifest.styles) declared.push(['styles', '.css']);
    expect(declared.length, 'need at least main or backend').toBeGreaterThan(0);
    for (const [key, ext] of declared) {
      const value = String(pkg.manifest[key]);
      expect(value, `${key} must be a bare root filename`).toMatch(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/);
      expect(value.endsWith(ext), `${key} must end with ${ext}`).toBe(true);
      const file = join(distDir, value);
      expect(existsSync(file), `missing ${value}`).toBe(true);
      expect(statSync(file).size, `${value} is empty`).toBeGreaterThan(0);
    }
    if (pkg.manifest.styles && !pkg.manifest.main) {
      throw new Error('styles requires a frontend main entry');
    }
  });
});

describe('package layout hygiene', () => {
  it('keeps dist root limited to manifest + declared entries', () => {
    const expected = new Set<string>(['manifest.json']);
    for (const key of ['main', 'backend', 'styles']) {
      if (pkg.manifest[key]) expected.add(String(pkg.manifest[key]));
    }
    expect([...pkg.rootFiles].sort()).toEqual([...expected].sort());
  });

  it('ships payload (sourcemaps, license) only under assets/', () => {
    expect(pkg.assetFiles.length).toBeGreaterThan(0);
    for (const name of pkg.assetFiles) {
      expect(name).toMatch(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/);
    }
    expect(pkg.assetFiles).toContain('LICENSE');
    for (const bundle of [pkg.manifest.main, pkg.manifest.backend].filter(Boolean)) {
      const text = readFileSync(join(distDir, String(bundle)), 'utf8');
      const match = text.match(/sourceMappingURL=(\S+)\s*$/);
      expect(match, `${bundle} must link its map`).not.toBeNull();
      expect(match![1], `${bundle} map must live in assets/`).toBe(`assets/${bundle}.map`);
      expect(existsSync(join(distDir, match![1])), `missing ${match![1]}`).toBe(true);
    }
  });

  it('contains no symlinks, caches, node_modules or data inside dist', () => {
    const all = walkFiles(distDir).map((p) => p.slice(distDir.length + 1));
    for (const rel of all) {
      expect(rel).not.toMatch(/(^|\/)(node_modules|__pycache__|data)(\/|$)/);
      expect(rel).not.toMatch(/(^|\/)\.env/);
    }
  });
});

describe('release zip preflight', () => {
  const semver = /^[0-9]+\.[0-9]+\.[0-9]+$/;
  it('names the asset <id>-<version>.zip with portable ASCII path rules', () => {
    expect(pkg.zipName).toMatch(/^[a-zA-Z0-9][a-zA-Z0-9._-]*\.zip$/);
    expect(pkg.zipName.length).toBeLessThanOrEqual(128);
    const [, version] = pkg.zipName.match(new RegExp(`^${pkg.manifest.id}-(.*)\\.zip$`)) ?? [];
    expect(version).toMatch(semver);
    for (const entry of pkg.zipEntries) {
      expect(entry).toMatch(/^[\x20-\x7E]+$/); // ASCII only
      for (const seg of entry.split('/')) {
        expect(seg).toMatch(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/);
        expect(seg.length).toBeLessThanOrEqual(128);
      }
      expect(entry.split('/').length).toBeLessThanOrEqual(16);
      expect(entry.length).toBeLessThanOrEqual(240);
    }
  });

  it('stores manifest.json and declared entries at the archive root only', () => {
    expect(pkg.zipEntries).toContain('manifest.json');
    const rootEntries = pkg.zipEntries.filter((e) => !e.includes('/'));
    const expected = new Set<string>(['manifest.json']);
    for (const key of ['main', 'backend', 'styles']) {
      if (pkg.manifest[key]) expected.add(String(pkg.manifest[key]));
    }
    for (const entry of rootEntries) expect(expected.has(entry), `stray root file ${entry}`).toBe(true);
  });

  it('stays within catalog limits and integrity checks', () => {
    expect(pkg.zipBytes).toBeLessThanOrEqual(16 * MIB);
    expect(pkg.zipEntries.length).toBeLessThanOrEqual(768);
    const test = spawnSync('unzip', ['-t', join(repoRoot, pkg.zipName)], { encoding: 'utf8' });
    expect(test.status, test.stdout + test.stderr).toBe(0);
    const manifestBytes = Buffer.byteLength(JSON.stringify(pkg.manifest));
    expect(manifestBytes).toBeLessThanOrEqual(32 * 1024);
  });

  it('archive manifest matches the built manifest', () => {
    const extracted = spawnSync('unzip', ['-p', join(repoRoot, pkg.zipName), 'manifest.json'], {
      encoding: 'utf8',
      maxBuffer: 4 * MIB,
    });
    expect(extracted.status).toBe(0);
    expect(JSON.parse(extracted.stdout)).toEqual(pkg.manifest);
  });
});
