/** @vitest-environment node */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { describe, it } from 'vitest';

// Real cache admission functions, with only external storage/transport boundaries
// replaced by synthetic counters. No audio, network, browser or provider access.
const source = readFileSync(new URL('./streamCache.ts', import.meta.url), 'utf8');
const start = source.indexOf('function isAlreadyLocalEnvelope');
const end = source.indexOf('/** Prefetch + progress toast;', start);
assert.ok(start >= 0 && end > start);
const code = stripTypeScriptTypes(source.slice(start, end).replace(/^export /gm, ''));
const createCore = new Function(
  'loadAggressiveOfflineCacheEnabled', 'loadStreamCacheEnabled', 'getNetworkPlayPolicy',
  'streamCacheKey', 'getStreamCacheEnvelope', 'isCatalogPreviewUrl', 'shouldCacheEnvelope',
  'buildFullStreamDownloadUrl', 'aggressiveCacheMaxBytes', 'probeRemoteContentLength',
  'fetchAudioBlobWithProgress', 'putStreamCacheEntry', 'console',
  code + '\nreturn {prefetchFullTrack,silentPrefetchTrackIntoStreamCache};',
);
type State = 'unmetered' | 'metered' | 'unknown' | 'offline';
type Mode = 'silent' | 'wifi' | 'explicit' | 'default';
const envelope = { envelopeId: 'fixture', artist: 'Fixture', title: 'Fixture', provider: 'catalog', url: 'https://example.invalid/no-media' };
async function exercise({initial, afterCache, afterHead, mode = 'silent', cached = false}: {
  initial: State; afterCache?: State; afterHead?: State; mode?: Mode; cached?: boolean;
}) {
  let state = initial;
  const calls = { cacheReads: 0, heads: 0, downloads: 0, stores: 0 };
  const stored = { ...envelope, provider: 'stream-cache', url: 'blob:synthetic-cache' };
  const core = createCore(
    () => mode === 'explicit' || state === 'unmetered',
    () => true, () => state, () => 'fixture',
    async () => {
      calls.cacheReads++;
      await Promise.resolve();
      if (afterCache) state = afterCache;
      return cached || calls.stores ? stored : null;
    },
    () => false, () => true, (url: string) => url, () => 100,
    async () => {
      calls.heads++;
      await Promise.resolve();
      if (afterHead) state = afterHead;
      return 10;
    },
    async () => { calls.downloads++; return { size: 10, type: 'application/octet-stream' }; },
    async () => { calls.stores++; },
    { warn() {} },
  );
  const result = mode === 'explicit' || mode === 'default'
    ? await core.prefetchFullTrack(envelope)
    : await core.silentPrefetchTrackIntoStreamCache(envelope, undefined, { requireUnmetered: mode === 'wifi' });
  return { calls, result };
}
describe('stream-cache admission rechecks after asynchronous storage and HEAD', () => {
  const cases = [
    { label: 'silent Wi-Fi to unknown after cache read', initial: 'unmetered', afterCache: 'unknown', heads: 0 },
    { label: 'silent metered to unknown after cache read', initial: 'metered', afterCache: 'unknown', heads: 0 },
    { label: 'silent Wi-Fi to offline during HEAD', initial: 'unmetered', afterHead: 'offline', heads: 1 },
    { label: 'silent Wi-Fi to unknown during HEAD', initial: 'unmetered', afterHead: 'unknown', heads: 1 },
    { label: 'explicit foreground Wi-Fi to offline during HEAD', initial: 'unmetered', afterHead: 'offline', mode: 'explicit', heads: 1 },
    { label: 'Wi-Fi-only admission becomes metered', initial: 'unmetered', afterCache: 'metered', mode: 'wifi', heads: 0 },
    { label: 'automatic aggressive becomes unknown', initial: 'unmetered', afterHead: 'unknown', mode: 'default', heads: 1 },
  ] as const;
  for (const scenario of cases) {
    it(scenario.label, async () => {
      const { calls, result } = await exercise(scenario);
      assert.deepEqual(calls, { cacheReads: 1, heads: scenario.heads, downloads: 0, stores: 0 });
      assert.deepEqual(result, { ok: false, reason: 'disabled' });
    });
  }
  it('positive controls prove admitted requests execute', async () => {
    for (const [initial, mode] of [['unmetered', 'silent'], ['metered', 'silent'], ['unknown','explicit'], ['unmetered','wifi']] as const) {
      const { calls, result } = await exercise({ initial, mode });
      assert.deepEqual(calls, { cacheReads: 2, heads: 1, downloads: 1, stores: 1 });
      assert.equal(result.ok, true);
      assert.equal(result.fromCache, false);
    }
  });
  it('offline cached envelope returns with no network boundary crossed', async () => {
    const { calls, result } = await exercise({ initial: 'offline', cached: true });
    assert.deepEqual(calls, { cacheReads: 1, heads: 0, downloads: 0, stores: 0 });
    assert.equal(result.ok, true);
    assert.equal(result.fromCache, true);
  });
});
