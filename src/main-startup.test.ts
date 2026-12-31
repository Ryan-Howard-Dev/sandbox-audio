import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { describe, it, vi } from 'vitest';
import { safeBoot } from './bootTasks';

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
      "safeBoot('ensureDesktopSandboxDefaults', () => ensureDesktopSandboxDefaults());",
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

describe('deferred boot error isolation', () => {
  it('actually invokes the wrapped task once, then allows the next task', () => {
    const first = vi.fn();
    const next = vi.fn();
    assert.equal(safeBoot('first', first), undefined);
    safeBoot('next', next);
    assert.equal(first.mock.calls.length, 1);
    assert.equal(next.mock.calls.length, 1);
  });

  it('contains synchronous failure and still invokes the next task', () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = new Error('fixture sync failure');
    const next = vi.fn();
    try {
      assert.doesNotThrow(() => safeBoot('failed', () => { throw error; }));
      safeBoot('next', next);
      assert.deepEqual(warning.mock.calls, [['[Sandbox] boot task failed (failed):', error]]);
      assert.equal(next.mock.calls.length, 1);
    } finally {
      warning.mockRestore();
    }
  });

  it('handles rejected asynchronous tasks without preventing the next task', async () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = new Error('fixture async failure');
    const next = vi.fn();
    try {
      assert.equal(safeBoot('failed async', () => Promise.reject(error)), undefined);
      safeBoot('next', next);
      await Promise.resolve();
      assert.deepEqual(warning.mock.calls, [['[Sandbox] boot task failed (failed async):', error]]);
      assert.equal(next.mock.calls.length, 1);
    } finally {
      warning.mockRestore();
    }
  });
});
