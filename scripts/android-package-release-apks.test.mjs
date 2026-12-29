import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';

const original = fileURLToPath(new URL('./android-package-release-apks.mjs', import.meta.url));
const abis = ['arm64-v8a', 'armeabi-v7a', 'x86', 'x86_64'];
function run(gradle, env = {}, check) {
  const root = mkdtempSync(join(tmpdir(), 'android-package-version-'));
  try {
    mkdirSync(join(root, 'scripts'));
    cpSync(original, join(root, 'scripts/android-package-release-apks.mjs'));
    const apkDir = join(root, 'android/app/build/outputs/apk/release');
    mkdirSync(apkDir, { recursive: true });
    writeFileSync(join(root, 'android/app/build.gradle'), gradle);
    writeFileSync(join(root, 'package.json'), JSON.stringify({ version: '1.0.0' }));
    for (const abi of abis) {
      const suffix = abi.startsWith('arm') ? '-unsigned' : '';
      writeFileSync(join(apkDir, `app-${abi}-release${suffix}.apk`), `fixture:${abi}`);
    }
    const result = spawnSync(process.execPath, [join(root, 'scripts/android-package-release-apks.mjs')], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_REF_NAME: '', RELEASE_VERSION: '', ...env },
    });
    check(result, join(root, 'release-android'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
function checkVersion(version) {
  return (result, out) => {
    assert.equal(result.status, 0, result.stderr);
    const names = abis.map((abi) => `sandbox-music-${version}-${abi}.apk`).sort();
    assert.deepEqual(readdirSync(out).sort(), ['SHA256SUMS', ...names].sort());
    const sums = names.map((name) => `${createHash('sha256').update(readFileSync(join(out, name))).digest('hex')}  ${name}`);
    assert.deepEqual(readFileSync(join(out, 'SHA256SUMS'), 'utf8').trim().split('\n').sort(), sums.sort());
    for (const abi of abis) assert.equal(readFileSync(join(out, `sandbox-music-${version}-${abi}.apk`), 'utf8'), `fixture:${abi}`);
  };
}
function checkRejected(result, out) {
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /exactly one filename-safe literal Android versionName/);
  assert.equal(existsSync(out), false);
}
test('Android version, not desktop package version, names all four byte-identical APKs', () => {
  run('android {\n  versionName "0.54.0"\n}\n', {}, checkVersion('0.54.0'));
});
test('release-tag and environment version do not rename APKs to a different version', () => {
  run("versionName '0.54.0'\n", { GITHUB_REF_NAME: 'v1.0.0', RELEASE_VERSION: 'v1.0.0' }, checkVersion('0.54.0'));
});
test('pull-request ref cannot create a nested path', () => {
  run('versionName "0.54.0"\n', { GITHUB_REF_NAME: '123/merge' }, checkVersion('0.54.0'));
});
test('a safe Android prerelease version is preserved', () => {
  run('versionName "0.54.0-beta.1" // Android version\n', {}, checkVersion('0.54.0-beta.1'));
});
test('missing Android version fails before creating output', () => run('versionCode 534\n', {}, checkRejected));
test('ambiguous Android versions fail before creating output', () => run('versionName "0.54.0"\nversionName "0.55.0"\n', {}, checkRejected));
test('path separators and nonliteral Android versions are rejected', () => {
  run('versionName "../bad"\n', {}, checkRejected);
  run('versionName project.version\n', {}, checkRejected);
});
