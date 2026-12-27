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
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'src-tauri', 'resources', 'node');
const outExe = join(outDir, 'node.exe');
const outNotice = join(outDir, 'LICENSE');
// Keep proof outside bundled resources, under the repository's ignored .tmp_* pattern.
const linuxProofDir = join(root, '.tmp_node-fetch-proof');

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
// Official Linux archive checksums (SHASUMS256.txt); update with NODE_VERSION.
const LINUX_ARCHIVE_SHA256 = Object.freeze({
  'node-v22.16.0-linux-x64.tar.xz': 'f4cb75bb036f0d0eddf6b79d9596df1aaab9ddccd6a20bf489be5abe9467e84e',
  'node-v22.16.0-linux-arm64.tar.xz': 'eab80cb88f8fda1e65f5e8d0420c9809bdb320b03fd34976ab7161b6e703b910',
});
class LinuxArchiveIntegrityError extends Error {}
class NodeNoticeIntegrityError extends Error {}
// Official v22.16.0 LICENSE, copied by the upstream Unix/Windows package builders.
// Accept only the exact LF or CRLF representation; preserve the archived bytes.
const NODE_NOTICE_SHA256 = [
  '1ae62e2015784ba438db7b04ebd33f3c4ff3efdb824c111c4ececd99945fd52d',
  '0fa7833794553b38c02f14c5b86a708dc79372fde5232fe2ca97b52135ee08eb',
];

async function digestRegularFile(file) {
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.size === 0) throw new Error(`Missing or empty required file: ${file}`);
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function requirePinnedFile(file, expected) {
  if (await digestRegularFile(file) !== expected) throw new Error(`SHA-256 mismatch: ${file}`);
}

async function requireNodeNotice(file) {
  for (const expected of NODE_NOTICE_SHA256) {
    try {
      await requirePinnedFile(file, expected);
      return;
    } catch {
      // Try the other official line-ending representation.
    }
  }
  throw new NodeNoticeIntegrityError(`Missing or unverified Node ${NODE_VERSION} LICENSE: ${file}`);
}

function bundledNodePresent() {
  return existsSync(outExe) || existsSync(join(outDir, 'node'));
}

async function installNodeNotice(extractedNotice) {
  try {
    renameSync(extractedNotice, outNotice);
    await requireNodeNotice(outNotice);
  } catch (err) {
    throw new NodeNoticeIntegrityError(`Cannot stage verified Node LICENSE: ${err instanceof Error ? err.message : err}`);
  }
}

function pathPresent(file) {
  return lstatSync(file, { throwIfNoEntry: false }) !== undefined;
}

async function verifyLinuxBundle() {
  const outBin = join(outDir, 'node');
  if (pathPresent(outExe)) throw new LinuxArchiveIntegrityError('Unexpected Windows runtime in Linux bundle.');
  if (!pathPresent(outBin)) return;
  try {
    await requireNodeNotice(outNotice);
    const target = nodeDistFor(process.platform, process.arch);
    const name = `${target.dist}.${target.ext}`;
    const archive = join(linuxProofDir, name);
    const expected = LINUX_ARCHIVE_SHA256[name];
    if (!expected) throw new Error('No pinned Linux archive.');
    await requirePinnedFile(archive, expected);
    const stat = lstatSync(outBin);
    if (!stat.isFile() || !(stat.mode & 0o111)) throw new Error('Linux runtime must be an executable regular file.');
    // Recompute from the authenticated archive, never from a locally writable checksum marker.
    const tar = spawn('tar', ['-xOf', archive, `${target.dist}/bin/node`], { stdio: ['ignore', 'pipe', 'ignore'] });
    const exited = once(tar, 'close');
    // Observe errors immediately even before stdout completes.
    exited.catch(() => {});
    const hash = createHash('sha256');
    let size = 0;
    for await (const chunk of tar.stdout) { hash.update(chunk); size += chunk.length; }
    const [code, signal] = await exited;
    if (code !== 0 || signal !== null || size === 0) throw new Error('Cannot read pinned Linux archive runtime.');
    if (await digestRegularFile(outBin) !== hash.digest('hex')) throw new Error('Bundled Linux runtime does not match pinned archive.');
    console.log('[fetch-portable-node] Verified pinned Linux runtime and LICENSE.');
  } catch (error) {
    throw new LinuxArchiveIntegrityError(error instanceof Error ? error.message : String(error));
  }
}

async function verifyWindowsBundle() {
  if (process.platform === 'linux') { await verifyLinuxBundle(); return; }
  // The resource directory is bundled on every desktop platform, not just Windows.
  if (bundledNodePresent()) await requireNodeNotice(outNotice);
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
    try {
      if (process.platform === 'linux') await verifyLinuxBundle();
      else await requireNodeNotice(outNotice);
      console.log(`[fetch-portable-node] Already present with verified LICENSE: ${outBin}`);
      return;
    } catch {
      console.warn('[fetch-portable-node] Cached Unix runtime or LICENSE is unverified; recovering from the archive.');
    }
  }
  const tmpDir = join(root, '.tmp-node-fetch');
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });
  const archive = join(tmpDir, `${target.dist}.${target.ext}`);
  const url = `https://nodejs.org/dist/v${NODE_VERSION}/${target.dist}.${target.ext}`;
  console.log(`[fetch-portable-node] Downloading ${url}`);
  await download(url, archive);
  if (process.platform === 'linux') {
    const expected = LINUX_ARCHIVE_SHA256[`${target.dist}.${target.ext}`];
    if (!expected) throw new LinuxArchiveIntegrityError('No official SHA-256 pin for this Linux archive.');
    try {
      await requirePinnedFile(archive, expected);
    } catch (err) {
      throw new LinuxArchiveIntegrityError(err instanceof Error ? err.message : String(err));
    }
    console.log('[fetch-portable-node] Verified pinned Linux archive.');
  }

  // tar handles both .tar.gz and .tar.xz on Linux and macOS.
  execFileSync('tar', ['-xf', archive, '-C', tmpDir], { stdio: 'inherit' });
  const extracted = join(tmpDir, target.dist, 'bin', 'node');
  if (!existsSync(extracted)) throw new Error(`node not found after extract: ${extracted}`);
  const extractedNotice = join(tmpDir, target.dist, 'LICENSE');
  await requireNodeNotice(extractedNotice);

  mkdirSync(outDir, { recursive: true });
  const { copyFileSync, chmodSync, statSync } = await import('node:fs');
  copyFileSync(extracted, outBin);
  chmodSync(outBin, 0o755);
  await installNodeNotice(extractedNotice);
  if (process.platform === 'linux') {
    mkdirSync(linuxProofDir, { recursive: true });
    renameSync(archive, join(linuxProofDir, `${target.dist}.${target.ext}`));
    await verifyLinuxBundle();
  }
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
      await requireNodeNotice(outNotice);
      console.log(`[fetch-portable-node] Verified existing runtime and LICENSE: ${outExe}`);
      return;
    } catch {
      console.warn('[fetch-portable-node] Existing Windows runtime or LICENSE is not verified; replacing only after verification.');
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
    const extractedNotice = join(extractDir, NODE_DIST, 'LICENSE');
    await requireNodeNotice(extractedNotice);
    mkdirSync(outDir, { recursive: true });
    // The staged file is on the same filesystem; never delete the prior runtime first.
    renameSync(extractedExe, outExe);
    await installNodeNotice(extractedNotice);
    console.log(`[fetch-portable-node] Wrote verified executable: ${outExe}`);
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch(async (err) => {
  console.warn(`[fetch-portable-node] ${err instanceof Error ? err.message : err}`);
  if (err instanceof NodeNoticeIntegrityError) {
    console.error('[fetch-portable-node] Node LICENSE verification failed; packaging refused.');
    process.exitCode = 1;
    return;
  }
  if (err instanceof LinuxArchiveIntegrityError) {
    console.error('[fetch-portable-node] Linux archive integrity verification failed; packaging refused.');
    process.exitCode = 1;
    return;
  }
  if (process.platform === 'win32' && (process.argv.includes('--required') || process.argv.includes('--verify-windows-bundle'))) {
    console.error('[fetch-portable-node] Windows packaging requires the pinned bundled Node executable.');
    process.exitCode = 1;
    return;
  }
  // A failed Linux download cannot admit an unverified cached runtime.
  if (process.platform === 'linux') {
    try { await verifyLinuxBundle(); } catch (integrityError) {
      console.error(`[fetch-portable-node] ${integrityError.message}; packaging refused.`);
      process.exitCode = 1;
      return;
    }
  }
  // A failed download must not turn a stale cached executable into an unlicensed bundle.
  if (bundledNodePresent()) {
    try {
      await requireNodeNotice(outNotice);
    } catch (noticeError) {
      console.error(`[fetch-portable-node] ${noticeError.message}; packaging refused.`);
      process.exitCode = 1;
      return;
    }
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
