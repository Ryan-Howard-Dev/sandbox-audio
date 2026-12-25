#!/usr/bin/env node
/**
 * Download portable Node.js LTS (win-x64) for bundled Sandbox Server sidecar.
 * Writes src-tauri/resources/node/node.exe (~30MB) — included in NSIS/MSI resources.
 */

import { createReadStream, createWriteStream, existsSync, lstatSync, mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pipeline } from 'node:stream/promises';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'src-tauri', 'resources', 'node');
const outExe = join(outDir, 'node.exe');

/** Pin LTS — update when bumping desktop runtime. */
const NODE_VERSION = '22.16.0';

/**
 * Per-platform dist. This step used to bail on anything but Windows, so `resources/node/`
 * never existed on Linux or macOS while tauri.conf.json still declared it as a bundled
 * resource — the build then failed with `resource path 'resources/node' doesn't exist`.
 * That is R-007, and it made the Linux desktop build permanently red.
 */
function nodeDistFor(platform, arch) {
  if (platform === 'win32') return { dist: `node-v${NODE_VERSION}-win-x64`, ext: 'zip' };
  if (platform === 'darwin') {
    const a = arch === 'arm64' ? 'arm64' : 'x64';
    return { dist: `node-v${NODE_VERSION}-darwin-${a}`, ext: 'tar.gz' };
  }
  if (platform === 'linux') {
    const a = arch === 'arm64' ? 'arm64' : 'x64';
    return { dist: `node-v${NODE_VERSION}-linux-${a}`, ext: 'tar.xz' };
  }
  return null;
}

const NODE_DIST = `node-v${NODE_VERSION}-win-x64`;
// Exact official v22.16.0 SHASUMS256.txt entries; update with NODE_VERSION.
const WINDOWS_ZIP_SHA256 = '21c2d9735c80b8f86dab19305aa6a9f6f59bbc808f68de3eef09d5832e3bfbbd';
const WINDOWS_EXE_SHA256 = 'c5ff4c736112dd483c750fd4149d30c8a116db1a49b8b3ec88be4b65e6c86c19';

async function requirePinnedFile(file, expected) {
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size === 0) throw new Error(`Missing or empty required file: ${file}`);
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  if (hash.digest('hex') !== expected) throw new Error(`SHA-256 mismatch: ${file}`);
}

async function verifyWindowsBundle() {
  if (process.platform !== 'win32') return;
  await requirePinnedFile(outExe, WINDOWS_EXE_SHA256);
  const entrypoint = join(root, 'dist', 'tier34-server.mjs');
  const stat = lstatSync(entrypoint);
  if (!stat.isFile() || stat.size === 0) throw new Error(`Missing or empty server entrypoint: ${entrypoint}`);
  // Parse with the bundled runtime itself, not Node on the build host's PATH.
  execFileSync(outExe, ['--check', entrypoint], { stdio: 'inherit' });
  console.log('[fetch-portable-node] Verified pinned Windows Node and server entrypoint.');
}

async function download(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  await pipeline(res.body, createWriteStream(dest));
}

/** Unix: pull node out of the official tarball into resources/node/node. */
async function fetchUnixNode(target) {
  const outBin = join(outDir, 'node');
  if (existsSync(outBin) && !process.argv.includes('--force')) {
    console.log(`[fetch-portable-node] Already present: ${outBin}`);
    return;
  }
  const tmpDir = join(root, '.tmp-node-fetch');
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });
  const archive = join(tmpDir, `${target.dist}.${target.ext}`);
  const url = `https://nodejs.org/dist/v${NODE_VERSION}/${target.dist}.${target.ext}`;
  console.log(`[fetch-portable-node] Downloading ${url}`);
  await download(url, archive);

  // tar handles both .tar.gz and .tar.xz on Linux and macOS.
  execFileSync('tar', ['-xf', archive, '-C', tmpDir], { stdio: 'inherit' });
  const extracted = join(tmpDir, target.dist, 'bin', 'node');
  if (!existsSync(extracted)) throw new Error(`node not found after extract: ${extracted}`);

  mkdirSync(outDir, { recursive: true });
  const { copyFileSync, chmodSync, statSync } = await import('node:fs');
  copyFileSync(extracted, outBin);
  chmodSync(outBin, 0o755);
  rmSync(tmpDir, { recursive: true, force: true });
  console.log(
    `[fetch-portable-node] Wrote ${outBin} (${Math.round(statSync(outBin).size / 1024 / 1024)} MB)`,
  );
}

async function main() {
  if (process.argv.includes('--verify-windows-bundle')) {
    await verifyWindowsBundle();
    return;
  }
  const target = nodeDistFor(process.platform, process.arch);
  if (!target) {
    // Still create the directory: tauri.conf.json declares it unconditionally, and a missing
    // path fails the bundle outright rather than degrading to system Node.
    mkdirSync(outDir, { recursive: true });
    console.log(`[fetch-portable-node] No dist for ${process.platform}/${process.arch}`);
    process.exit(0);
  }

  if (process.platform !== 'win32') {
    await fetchUnixNode(target);
    process.exit(0);
  }

  if (existsSync(outExe) && !process.argv.includes('--force')) {
    try {
      await requirePinnedFile(outExe, WINDOWS_EXE_SHA256);
      console.log(`[fetch-portable-node] Verified existing: ${outExe}`);
      return;
    } catch {
      console.warn('[fetch-portable-node] Existing Windows runtime is not the pinned executable; replacing only after verification.');
    }
  }

  const tmpDir = mkdtempSync(join(root, '.tmp-node-fetch-win-'));
  try {
    const archive = join(tmpDir, `${NODE_DIST}.zip`);
    const url = `https://nodejs.org/dist/v${NODE_VERSION}/${NODE_DIST}.zip`;
    console.log(`[fetch-portable-node] Downloading ${url}`);
    await download(url, archive);
    await requirePinnedFile(archive, WINDOWS_ZIP_SHA256);

    const extractDir = join(tmpDir, 'extracted');
    console.log('[fetch-portable-node] Extracting verified Windows archive…');
    // Windows PowerShell 5.1 lacks the three-argument .NET overload used by
    // Expand-Archive -Force. Use the two-argument overload in a fresh directory.
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression.FileSystem; [System.IO.Compression.ZipFile]::ExtractToDirectory('${archive.replace(/'/g, "''")}', '${extractDir.replace(/'/g, "''")}')`,
      ],
      { stdio: 'inherit' },
    );

    const extractedExe = join(extractDir, NODE_DIST, 'node.exe');
    await requirePinnedFile(extractedExe, WINDOWS_EXE_SHA256);
    mkdirSync(outDir, { recursive: true });
    // The staged file is on the same filesystem; never delete the prior runtime first.
    renameSync(extractedExe, outExe);
    console.log(`[fetch-portable-node] Wrote verified executable: ${outExe}`);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.warn(`[fetch-portable-node] ${err instanceof Error ? err.message : err}`);
  if (process.platform === 'win32' && (process.argv.includes('--required') || process.argv.includes('--verify-windows-bundle'))) {
    console.error('[fetch-portable-node] Windows packaging requires the pinned bundled Node executable.');
    process.exitCode = 1;
    return;
  }
  console.warn('[fetch-portable-node] Desktop install will fall back to system Node on PATH.');
  // The directory must exist even when the download fails: tauri.conf.json lists it as a
  // bundled resource, and an absent path aborts the whole build instead of degrading.
  try {
    mkdirSync(outDir, { recursive: true });
  } catch {
    /* best effort */
  }
  process.exit(0);
});
