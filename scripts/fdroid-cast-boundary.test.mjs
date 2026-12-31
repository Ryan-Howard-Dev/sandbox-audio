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
  assert.match(metadata, /^Disabled: .+$/m);
  assert.match(metadata, /^    disable: .+$/m);
  assert.match(metadata, /^    commit: 046a33a2ee790442fb0737937cb9030a8e9290cd$/m);
  assert.match(metadata, /^UpdateCheckMode: Static$/m);
  assert.match(metadata, /^    gradleprops:\n      - sandboxFdroid=true$/m);
  assert.match(metadata, /^      - VITE_SANDBOX_FDROID=true npm run build:client$/m);
  assert.match(metadata, /^      - \.\/gradlew assembleRelease -PsandboxFdroid=true$/m);
  assert.doesNotMatch(metadata, /^\s*(?:CurrentVersion|CurrentVersionCode|AutoUpdateMode):/m);
}
test('local recipe, Gradle guard and exact packaging path are opt-in and fail closed', () => {
  assert.match(read('scripts/fdroid-prebuild.mjs'), /VITE_SANDBOX_FDROID: 'true'/);
  assert.match(read('scripts/fdroid-assemble-release.mjs'), /'assembleRelease', '-PsandboxFdroid=true'/);
  // The CI175 unsigned Cast-free parity source is verified, but the fdroiddata
  // recipe remains deliberately disabled until independent admission and approval.
  const metadata = read('metadata/fdroid/metadata.yml');
  assertDisabledRecipe(metadata);
  for (const required of [
    'VITE_SANDBOX_FDROID=true ',
    '      - sandboxFdroid=true\n',
    ' -PsandboxFdroid=true',
  ]) {
    assert.ok(metadata.includes(required));
    assert.throws(() => assertDisabledRecipe(metadata.replace(required, '')));
  }
  assert.throws(() => assertDisabledRecipe(metadata.replace(/^Disabled: .+$/m, '')));
  assert.throws(() => assertDisabledRecipe(metadata.replace(/^    disable: .+$/m, '')));
  assert.throws(() => assertDisabledRecipe(metadata.replace('046a33a2ee790442fb0737937cb9030a8e9290cd', '910e235b06befe1ac79187b3d7f81373065dbd59')));
  assert.throws(() => assertDisabledRecipe(metadata + '\nCurrentVersionCode: 534\n'));
  assert.doesNotMatch(metadata, /^\s*- Network\s*$/m);
  // Actual Cast-isolated build configuration is tested via scripts and Gradle,
  // not an invented active fdroiddata revision.
  assert.match(gradle, /if \(fdroidDistribution && \(!fdroidMarker \|\| html\.contains\('cast_sender\.js'\)\)\)/);
  assert.match(gradle, /if \(!fdroidDistribution && fdroidMarker\)/);
  const ci = read('.github/workflows/ci.yml');
  assert.match(ci, /:app:dependencies --configuration releaseRuntimeClasspath/);
  assert.match(ci, /python3 scripts\/verify-fdroid-cast-free\.py "\$\{apks\[@\]\}"/);
});
