import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { describe, it } from 'vitest';

const source = readFileSync(new URL('./main.tsx', import.meta.url), 'utf8');

describe('main startup module boundary', () => {
  it('does not statically import the optional cast or vinyl route', () => {
    for (const component of ['CinemaCastView', 'VinylWidgetView']) {
      assert.doesNotMatch(source, new RegExp(`^import\\s+[^\\n]*\\b${component}\\b[^\\n]*from\\s+['"][^'"]+['"]`, 'm'));
      assert.match(source, new RegExp(`const ${component} = lazy\\(\\(\\) => import\\(['"]\\./stations/${component}['"]\\)\\);`));
    }
  });

  it('retains vinyl-first route selection inside the existing Suspense boundary', () => {
    assert.match(source, /const RootView = isVinylWidgetView\(\)\s*\? VinylWidgetView\s*:\s*isCinemaCastView\(\)\s*\? CinemaCastView\s*:\s*SandboxShell;/);
    assert.match(source, /<Suspense fallback=\{null\}>\s*<RootView\s*\/>\s*<\/Suspense>/);
  });

  it('retains critical initialisation and E2E registration before rendering', () => {
    const render = source.indexOf('createRoot(rootEl).render(');
    assert.ok(render > 0);
    let previous = -1;
    for (const required of [
      'installAirGapFetchGuard();',
      'initEngineTheme();',
      'const bootLanguage = initLanguage();',
      'initPlatformEnv();',
      'initAndroidSafeAreaInsets();',
      'initBootInteractivityGate();',
      'installE2eHandlerStubs();',
      "safeBoot('initE2eDeepLinks', () => initE2eDeepLinks());",
    ]) {
      const index = source.indexOf(required);
      assert.ok(index > previous && index < render, required);
      previous = index;
    }
    assert.match(source, /if \(__SANDBOX_ANDROID_E2E__\) \{\s*sandboxShellImport = import\('\.\/sandboxLayer3\.tsx'\);/);
  });

  it('retains restoration and notification initialisation in the original deferred boot path', () => {
    const start = source.indexOf('function runDeferredBootTasks(): void {');
    const end = source.indexOf('runAfterBootInteractive(() => {', start);
    assert.ok(start >= 0 && end > start);
    const deferred = source.slice(start, end);
    for (const required of [
      'ensureDesktopSandboxDefaults();',
      'ensureStreamCacheSmartDefaults();',
      'migrateLegacyResponseCaches();',
      'initPlaybackRestoreGuard();',
      'initPodcastEpisodeNotificationListeners()',
      'initNativeNotificationChannels()',
    ]) assert.ok(deferred.includes(required), required);
    assert.match(source.slice(end), /requestIdleCallback\(\(\) => runDeferredBootTasks\(\), \{ timeout: 1200 \}\)/);
    assert.match(source.slice(end), /window\.setTimeout\(runDeferredBootTasks, 0\)/);
  });
});
