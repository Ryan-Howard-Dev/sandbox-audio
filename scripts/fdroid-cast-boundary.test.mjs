import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { transformFdroidIndex, FDROID_INDEX_MARKER } from './fdroid-index-boundary.ts';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const gradle = read('android/app/build.gradle');
const java = 'android/app/src/';
const pkg = '/java/rd/sheepskin/sandboxmusic/';
test('normal HTML is byte-identical and F-Droid HTML removes actual Google sender', () => {
  const html = read('index.html');
  assert.equal(transformFdroidIndex(html, false), html);
  const safe = transformFdroidIndex(html, true);
  assert.ok(safe.includes(FDROID_INDEX_MARKER));
  assert.doesNotMatch(safe, /cast_sender\.js|gstatic\.com\/cv\/js\/sender/);
  assert.throws(() => transformFdroidIndex(html.replace('cast_sender.js', 'sender.js'), true));
  assert.throws(() => transformFdroidIndex(safe, true));
});
test('property is opt-in and exactly one Cast dependency sits behind the standard-only gate', () => {
  assert.match(gradle, /gradleProperty\('sandboxFdroid'\)\.orElse\('false'\)/);
  assert.equal((gradle.match(/play-services-cast-framework/g) || []).length, 1);
  assert.match(gradle, /if \(!fdroidDistribution\) \{\s*implementation "com\.google\.android\.gms:play-services-cast-framework:21\.5\.0"\s*\}/);
  assert.match(gradle, /java\.srcDir\(fdroidDistribution \? 'src\/fdroid\/java' : 'src\/cast\/java'\)/);
  assert.match(gradle, /if \(!fdroidDistribution && servicesJSON\.text\)/);
});
test('selected F-Droid implementation has no Play Services imports and unavailable plugin contract', () => {
  const standard = read(java + 'cast' + pkg + 'NativeCastPlugin.java');
  const free = read(java + 'fdroid' + pkg + 'NativeCastPlugin.java');
  assert.match(standard, /import com\.google\.android\.gms\.cast/);
  assert.doesNotMatch(free, /com\.google\.android\.gms|CastContext|CastOptionsProvider/);
  assert.match(free, /@CapacitorPlugin\(name = "NativeCast"\)/);
  for (const method of ['initialize','isAvailable','showDevicePicker','requestSession','endSession','syncPlayback']) assert.match(free,new RegExp('void '+method+'\\('));
  assert.match(free, /result\.put\("available", false\)/);
  assert.equal(fs.existsSync(new URL('../' + java + 'main' + pkg + 'NativeCastPlugin.java', import.meta.url)), false);
  assert.equal(fs.existsSync(new URL('../' + java + 'main' + pkg + 'CastOptionsProvider.java', import.meta.url)), false);
});
test('F-Droid-only manifest overlays remove the sole shared Cast provider registration', () => {
  const main = read('android/app/src/main/AndroidManifest.xml');
  const overlay = read('android/app/src/fdroid/AndroidManifest.xml');
  assert.equal((main.match(/com\.google\.android\.gms\.cast\.framework\.OPTIONS_PROVIDER_CLASS_NAME/g) || []).length, 1);
  assert.match(overlay, /android:name="com\.google\.android\.gms\.cast\.framework\.OPTIONS_PROVIDER_CLASS_NAME"\s+tools:node="remove"/);
  for (const variant of ['debug','release']) assert.match(gradle,new RegExp("getByName\\('"+variant+"'\\)\\.manifest\\.srcFile 'src/fdroid/AndroidManifest.xml'"));
  assert.match(read(java + 'main' + pkg + 'MainActivity.java'), /registerPlugin\(NativeCastPlugin\.class\)/);
});
test('F-Droid bridge, browser entry and sender loader fail closed; ordinary path remains present', () => {
  const bridge = read('src/nativeCast.ts');
  const browser = read('src/castPlatform.ts');
  const sender = read('src/castSender.ts');
  assert.match(bridge, /!isFdroidDistribution && Capacitor\.getPlatform\(\) === 'android'/);
  assert.match(browser, /if \(isFdroidDistribution\) return 'fdroid-distribution'/);
  assert.match(browser, /if \(isFdroidDistribution\) return false/);
  assert.match(sender, /CAST_SDK_URL = isFdroidDistribution \? ''/);
  assert.match(sender, /function loadCastSdkScript[\s\S]{0,100}if \(isFdroidDistribution\) return Promise\.reject/);
  assert.match(browser, /Independent Sonos \/ UPnP speakers remain available/);
});
function assertDisabledRecipe(metadata) {
  // This is the deliberately narrow, review-only YAML recipe shape. Ignore
  // comments when checking active fields; an old provenance comment is not an
  // active source pin or an enabled build.
  const lines = metadata.split(/\r?\n/).filter(line => !/^\s*(?:#.*)?$/.test(line));
  const appGates = lines.filter(line => /^['"]?Disabled['"]?\s*:/.test(line));
  assert.equal(appGates.length, 1, 'exactly one application-level disabled gate');
  assert.equal(appGates[0], 'Disabled: Distribution eligibility and release approval are outstanding');
  const updateModes = lines.filter(line => /^['"]?UpdateCheckMode['"]?\s*:/.test(line));
  assert.deepEqual(updateModes, ['UpdateCheckMode: Static']);
  assert.doesNotMatch(metadata, /^\s*['"]?(?:CurrentVersion|CurrentVersionCode|AutoUpdateMode)['"]?\s*:/m);
  assert.match(metadata, /^  # Historical CI #175 unsigned Cast-free parity source: 046a33a2ee790442fb0737937cb9030a8e9290cd\.$/m);
  assert.deepEqual(lines.filter(line => /^['"]?Builds['"]?\s*:/.test(line)), ['Builds:']);
  const start = lines.indexOf('Builds:') + 1;
  const next = lines.findIndex((line, i) => i >= start && /^\S/.test(line));
  const build = lines.slice(start, next === -1 ? undefined : next);
  // Exact reviewed one-build shape: no second enabled record, prebuild
  // compilation, scanner bypass, extra assembly command or ambiguous ABI.
  assert.deepEqual(build, [
    "  - versionName: '0.54.0'",
    '    versionCode: 534',
    '    commit: e3280009b5b5c77ef465fa3e418925a6e9ad127d',
    '    disable: CI186 parity candidate only; scanner, dependency eligibility, ARM64 output and release approval unresolved',
    '    subdir: android',
    '    gradle:',
    '      - yes',
    '    gradleprops:',
    '      - sandboxFdroid=true',
    '    init:',
    '      - cd ..',
    '      - npm ci',
    '    build:',
    '      - cd ..',
    '      - VITE_SANDBOX_FDROID=true npm run build:client',
    '      - npx --no-install cap sync android',
    '    output: app/build/outputs/apk/release/app-arm64-v8a-release-unsigned.apk',
  ]);
}
test('local recipe, Gradle guard and exact packaging path are opt-in and fail closed', () => {
  assert.match(read('scripts/fdroid-prebuild.mjs'), /VITE_SANDBOX_FDROID: 'true'/);
  assert.match(read('scripts/fdroid-assemble-release.mjs'), /'assembleRelease', '-PsandboxFdroid=true'/);
  // CI186 is the reviewed unsigned parity source, not an admitted F-Droid
  // release. Keep both disable gates, exact source and build phases fail closed.
  const metadata = read('metadata/fdroid/metadata.yml');
  assertDisabledRecipe(metadata);
  const rejected = [
    ['missing app disable', metadata.replace(/^Disabled: .+$/m, '')],
    ['false app disable', metadata.replace(/^Disabled: .+$/m, 'Disabled: false')],
    ['null app disable', metadata.replace(/^Disabled: .+$/m, 'Disabled: null')],
    ['quoted duplicate app disable', metadata.replace(/^Disabled: .+$/m, '$&\n"Disabled": false')],
    ['blank app disable', metadata.replace(/^Disabled: .+$/m, 'Disabled: ')],
    ['comment-only app disable', metadata.replace(/^Disabled: .+$/m, '# $&')],
    ['duplicate app disable', metadata.replace(/^Disabled: .+$/m, '$&\nDisabled: false')],
    ['missing build disable', metadata.replace(/^    disable: .+$/m, '')],
    ['false build disable', metadata.replace(/^    disable: .+$/m, '    disable: false')],
    ['null build disable', metadata.replace(/^    disable: .+$/m, '    disable: null')],
    ['blank build disable', metadata.replace(/^    disable: .+$/m, '    disable: ')],
    ['comment-only build disable', metadata.replace(/^    disable: .+$/m, '    #$&')],
    ['duplicate build disable', metadata.replace(/^    disable: .+$/m, '$&\n    disable: false')],
    ['stale active source', metadata.replace(/^    commit: .+$/m, '    commit: 046a33a2ee790442fb0737937cb9030a8e9290cd')],
    ['missing historical source', metadata.replace('046a33a2ee790442fb0737937cb9030a8e9290cd', '910e235b06befe1ac79187b3d7f81373065dbd59')],
    ['wrong version code', metadata.replace('versionCode: 534', 'versionCode: 535')],
    ['wrong version name', metadata.replace("versionName: '0.54.0'", "versionName: '0.55.0'")],
    ['missing Vite opt-in', metadata.replace('VITE_SANDBOX_FDROID=true ', '')],
    ['missing Gradle opt-in', metadata.replace('      - sandboxFdroid=true\n', '')],
    ['missing declarative Gradle', metadata.replace('    gradle:\n      - yes\n', '')],
    ['missing locked npm preparation', metadata.replace('      - npm ci\n', '')],
    ['wrong build phase', metadata.replace('    build:', '    prebuild:')],
    ['missing Capacitor sync', metadata.replace('      - npx --no-install cap sync android\n', '')],
    ['duplicate assembly', metadata.replace('      - npx --no-install cap sync android', '$&\n      - ./gradlew assembleRelease -PsandboxFdroid=true')],
    ['scanner masking', metadata.replace('    init:', '    scanignore:\n      - node_modules\n    init:')],
    ['scanner deletion', metadata.replace('    init:', '    scandelete:\n      - node_modules\n    init:')],
    ['missing output', metadata.replace(/^    output: .+$/m, '')],
    ['ambiguous ABI output', metadata.replace('app-arm64-v8a-release-unsigned.apk', '*.apk')],
    ['duplicate Builds key', metadata + '\nBuilds: []\n'],
    ['quoted duplicate Builds key', metadata + '\n"Builds": []\n'],
    ['second enabled build', metadata.replace(/^    output: .+$/m, "$&\n  - versionName: '0.54.0'\n    versionCode: 534")],
    ['enabled auto updates', metadata.replace('UpdateCheckMode: Static', 'UpdateCheckMode: Tags')],
    ['active CurrentVersion', metadata + '\nCurrentVersion: 0.54.0\n'],
    ['active CurrentVersionCode', metadata + '\nCurrentVersionCode: 534\n'],
    ['active AutoUpdateMode', metadata + '\nAutoUpdateMode: Version\n'],
  ];
  for (const [label, changed] of rejected) {
    assert.notEqual(changed, metadata, label + ' fixture did not change metadata');
    assert.throws(() => assertDisabledRecipe(changed), label);
  }
  assert.doesNotMatch(metadata, /^\s*- Network\s*$/m);
  // Actual Cast-isolated build configuration is tested via scripts and Gradle,
  // not an invented active fdroiddata revision.
  assert.match(gradle, /if \(fdroidDistribution && \(!fdroidMarker \|\| html\.contains\('cast_sender\.js'\)\)\)/);
  assert.match(gradle, /if \(!fdroidDistribution && fdroidMarker\)/);
  const ci = read('.github/workflows/ci.yml');
  assert.match(ci, /:app:dependencies --configuration releaseRuntimeClasspath/);
  assert.match(ci, /python3 scripts\/verify-fdroid-cast-free\.py "\$\{apks\[@\]\}"/);
});
