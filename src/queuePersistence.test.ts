/**
 * @vitest-environment node
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaEnvelope } from './sandboxLayer1';
import {
  clearPersistedCurrentTrack,
  clearPersistedQueue,
  flushQueueState,
  initQueuePersistenceLifecycle,
  loadQueueState,
  rehydrateQueueState,
  saveQueueState,
  type PersistedQueueState,
} from './queuePersistence';
import { prefsGetItem, prefsSetItem, prefsRemoveItem } from './prefsStorage';

vi.mock('./prefsStorage', () => ({
  prefsGetItem: vi.fn(() => null),
  prefsSetItem: vi.fn(),
  prefsRemoveItem: vi.fn(),
}));

vi.mock('./lastPlayIntent', () => ({
  discardNonPersistableLastPlayIntent: vi.fn(),
  isPersistablePlayIntent: vi.fn(() => false),
  loadLastPlayIntent: vi.fn(() => null),
}));

const memory = new Map<string, string>();
const track = (
  envelopeId: string,
  sourceId: string,
  provider: MediaEnvelope['provider'] = 'local-vault',
  title = 'Fictional local metadata',
): MediaEnvelope => ({
  envelopeId, sourceId, provider, title, artist: 'Fixture',
  url: '', durationSeconds: 600, transport: 'element-src',
});

function restore(
  playQueue: MediaEnvelope[],
  queueIndex: number,
  currentTrackId: string,
  lockerEnvelopes: MediaEnvelope[],
) {
  saveQueueState({
    playQueue, queueIndex, currentTrackId, shuffleOn: false, repeatMode: 'none',
    currentTimeSeconds: 137, wasPlaying: true,
  }, { immediate: true });
  const saved = loadQueueState();
  expect(saved?.currentTimeSeconds).toBe(137);
  const restored = rehydrateQueueState(saved, { lockerEnvelopes, playHistory: [] });
  expect(restored).not.toBeNull();
  if (!restored) throw new Error('Expected a retained queue');
  expect(restored.wasPlaying).toBe(false);
  return restored;
}

describe('queue persistence source identity', () => {
  beforeEach(() => {
    memory.clear();
    vi.mocked(prefsGetItem).mockImplementation((key) => memory.get(key) ?? null);
    vi.mocked(prefsSetItem).mockImplementation((key, value) => {
      memory.set(key, value);
      return true;
    });
    vi.mocked(prefsRemoveItem).mockImplementation((key) => {
      memory.delete(key);
    });
  });

  it('restores a verified local alias at its own offset after earlier rows drop', () => {
    const missing = track('missing', 'not-found', 'local-vault', '');
    const other = track('local-b', 'b');
    const alias = track('legacy-copy', 'a');
    const canonical = track('local-a', 'a');
    const restored = restore([missing, other, alias], 1, alias.envelopeId, [other, canonical]);
    expect(restored.playQueue.map((entry) => entry.envelopeId)).toEqual(['local-b', 'local-a']);
    expect(restored.queueIndex).toBe(1);
    expect(restored.currentTrackId).toBe(canonical.envelopeId);
    expect(restored.currentTimeSeconds).toBe(137);
  });

  it('prefers the original local source even when an earlier row reuses the saved display ID', () => {
    const earlier = track('other-ref', 'unrelated');
    const saved = track('saved', 'correct');
    const unrelated = track('saved', 'unrelated');
    const correct = track('canonical-correct', 'correct');
    const restored = restore([earlier, saved], 0, saved.envelopeId, [unrelated, correct]);
    expect(restored.queueIndex).toBe(1);
    expect(restored.currentTrackId).toBe(correct.envelopeId);
    expect(restored.currentTimeSeconds).toBe(137);
  });

  it('does not reuse a locker object with the same ID but a contradictory source', () => {
    const saved = track('local-conflicting', 'old-source');
    const unrelated = track('local-conflicting', 'new-source', 'local-vault', 'Unrelated metadata');
    const restored = restore([saved], 0, saved.envelopeId, [unrelated]);
    expect(restored.playQueue[0].sourceId).toBe(saved.sourceId);
    expect(restored.playQueue[0].title).toBe(saved.title);
    expect(restored.playQueue[0].url).toBe('');
    expect(restored.currentTimeSeconds).toBe(0);
  });

  it('retains original local metadata, not a conflicting provider, at zero offset', () => {
    const saved = track('legacy-copy', 'a');
    const unrelated = track('remote-a', 'a', 'https', 'Unrelated metadata');
    const restored = restore([saved], 0, saved.envelopeId, [unrelated]);
    expect(restored.currentTrackId).toBe(saved.envelopeId);
    expect(restored.playQueue[0].provider).toBe('local-vault');
    expect(restored.playQueue[0].url).toBe('');
    expect(restored.currentTimeSeconds).toBe(0);
    const sameId = { ...unrelated, envelopeId: saved.envelopeId };
    expect(restore([saved], 0, saved.envelopeId, [sameId]).currentTimeSeconds).toBe(0);
  });

  it('does not choose between duplicate locker source matches, even with an exact display ID', () => {
    const saved = track('local-dup', 'dup');
    const exact = track('local-dup', 'dup', 'local-vault', 'First competing locker');
    const alias = track('local-other', 'dup', 'local-vault', 'Second competing locker');
    for (const locker of [[exact, alias], [alias, exact]]) {
      const restored = restore([saved], 0, saved.envelopeId, locker);
      expect(restored.playQueue[0].title).toBe(saved.title);
      expect(restored.playQueue[0].url).toBe('');
      expect(restored.currentTimeSeconds).toBe(0);
    }
  });

  it('retains unresolved metadata without treating it as verified source identity', () => {
    const saved = track('local-missing', 'm');
    const restored = restore([saved], 0, saved.envelopeId, []);
    expect(restored.currentTrackId).toBe(saved.envelopeId);
    expect(restored.playQueue[0].url).toBe('');
    expect(restored.currentTimeSeconds).toBe(0);
  });

  it('does not transfer offset to an ambiguous original saved ID', () => {
    const one = track('same-id', 'source-one');
    const two = track('same-id', 'source-two');
    expect(restore([one, two], 1, one.envelopeId, [one, two]).currentTimeSeconds).toBe(0);
  });

  it('keeps legacy incomplete or unknown source identity at zero offset', () => {
    const locker = track('legacy', 'known-source');
    const ref = { envelopeId: 'legacy', title: 'Legacy metadata', artist: 'Fixture' };
    const state: PersistedQueueState = {
      version: 1, savedAt: 100, playQueue: [ref], queueIndex: 0,
      shuffleOn: false, repeatMode: 'none', currentTrackId: 'legacy',
      currentTimeSeconds: 137, wasPlaying: false,
    };
    expect(rehydrateQueueState(state, { lockerEnvelopes: [locker], playHistory: [] })?.currentTimeSeconds).toBe(0);
    expect(restore([track('legacy', 'known-source', 'unknown')], 0, 'legacy', [locker]).currentTimeSeconds).toBe(0);
  });

  it('retains the position of an exact verified canonical source', () => {
    const other = track('local-b', 'b');
    const saved = track('local-a', 'a');
    const restored = restore([other, saved], 0, saved.envelopeId, [saved, other]);
    expect(restored.currentTrackId).toBe(saved.envelopeId);
    expect(restored.queueIndex).toBe(1);
    expect(restored.currentTimeSeconds).toBe(137);
  });
});

describe('queue restoration lookup scaling', () => {
  it('retains identity and position without rescanning the entire locker per saved ref', () => {
    const queue = Array.from({ length: 200 }, (_, i) => track(`track-${i}`, `source-${i}`));
    let reads = 0;
    const locker = Array.from({ length: 1000 }, (_, i) => {
      const entry = track(`track-${i}`, `source-${i}`);
      const source = entry.sourceId;
      return { ...entry, get sourceId() { reads++; return source; } };
    });
    const state: PersistedQueueState = {
      version: 1, savedAt: 1, playQueue: queue, queueIndex: 199,
      currentTrackId: queue[199].envelopeId, currentTimeSeconds: 137,
      shuffleOn: false, repeatMode: 'none', wasPlaying: true,
    };
    const result = rehydrateQueueState(state, { lockerEnvelopes: locker, playHistory: [] });
    expect(result?.playQueue).toEqual(locker.slice(0, 200));
    expect(result?.queueIndex).toBe(199);
    expect(result?.currentTimeSeconds).toBe(137);
    expect(result?.wasPlaying).toBe(false);
    expect(reads).toBeLessThan(2500);
  });
});

describe('queue persistence transient write failure', () => {
  const fixture = (id: string) => ({
    playQueue: [track(id, id)], queueIndex: 0, currentTrackId: id,
    shuffleOn: false, repeatMode: 'none' as const, currentTimeSeconds: 137, wasPlaying: true,
  });
  let fail: 'none' | 'false' | 'throw';
  let releaseLifecycle: (() => void) | undefined;
  beforeEach(() => {
    vi.useFakeTimers();
    memory.clear();
    fail = 'none';
    vi.mocked(prefsGetItem).mockImplementation((key) => memory.get(key) ?? null);
    vi.mocked(prefsSetItem).mockClear().mockImplementation((key, value) => {
      if (fail === 'throw') throw new Error('Fictional storage denial');
      if (fail === 'false') return false;
      memory.set(key, value);
      return true;
    });
    vi.mocked(prefsRemoveItem).mockImplementation((key) => {
      memory.delete(key);
    });
    clearPersistedQueue();
  });
  afterEach(() => {
    releaseLifecycle?.();
    releaseLifecycle = undefined;
    clearPersistedQueue();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  it.each(['false', 'throw'] as const)('retains an immediate %s failure until an existing flush', (mode) => {
    saveQueueState(fixture('old'), { immediate: true });
    fail = mode;
    saveQueueState(fixture('latest'), { immediate: true });
    expect(loadQueueState()?.currentTrackId).toBe('old');
    expect(vi.getTimerCount()).toBe(0);
    const attempts = vi.mocked(prefsSetItem).mock.calls.length;
    flushQueueState();
    expect(vi.mocked(prefsSetItem).mock.calls.length).toBe(attempts + 1);
    expect(vi.getTimerCount()).toBe(0);
    fail = 'none';
    flushQueueState();
    expect(loadQueueState()?.currentTrackId).toBe('latest');
    const finished = vi.mocked(prefsSetItem).mock.calls.length;
    flushQueueState();
    expect(vi.mocked(prefsSetItem).mock.calls.length).toBe(finished);
  });

  it('retains a debounced denial, without creating another timer', () => {
    fail = 'false';
    saveQueueState(fixture('latest'));
    vi.runAllTimers();
    expect(vi.getTimerCount()).toBe(0);
    expect(loadQueueState()).toBeNull();
    fail = 'none';
    flushQueueState();
    expect(loadQueueState()?.currentTrackId).toBe('latest');
  });

  it('a newer successful save supersedes a failed older snapshot', () => {
    fail = 'false';
    saveQueueState(fixture('old'), { immediate: true });
    fail = 'none';
    saveQueueState(fixture('latest'), { immediate: true });
    flushQueueState();
    expect(loadQueueState()?.currentTrackId).toBe('latest');
    expect(vi.mocked(prefsSetItem).mock.calls.length).toBe(2);
  });

  it('explicitly clearing the saved player cannot resurrect a pending current track', () => {
    fail = 'false';
    saveQueueState(fixture('pending'), { immediate: true });
    clearPersistedCurrentTrack();
    fail = 'none';
    flushQueueState();
    expect(loadQueueState()?.playQueue).toHaveLength(1);
    expect(loadQueueState()?.currentTrackId).toBeNull();
    expect(loadQueueState()?.currentTimeSeconds).toBe(0);
    expect(loadQueueState()?.wasPlaying).toBe(false);
  });

  it('explicit queue clear wins over pending data and stale lifecycle, then admits a new save', () => {
    const stale = fixture('stale');
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    releaseLifecycle = initQueuePersistenceLifecycle(() => stale);
    fail = 'false';
    saveQueueState(stale, { immediate: true });
    clearPersistedQueue();
    fail = 'none';
    flushQueueState();
    expect(loadQueueState()).toBeNull();
    saveQueueState(fixture('new'), { immediate: true });
    expect(loadQueueState()?.currentTrackId).toBe('new');
  });

  it('retains a failed lifecycle snapshot for the next explicit flush', () => {
    saveQueueState(fixture('old'), { immediate: true });
    let current: ReturnType<typeof fixture> | null = fixture('latest');
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    releaseLifecycle = initQueuePersistenceLifecycle(() => current);
    fail = 'false';
    flushQueueState();
    expect(loadQueueState()?.currentTrackId).toBe('old');
    current = null;
    fail = 'none';
    flushQueueState();
    expect(loadQueueState()?.currentTrackId).toBe('latest');
  });

  it('clear-current remains authoritative over repeated stale lifecycle snapshots until a fresh explicit save', () => {
    const stale = fixture('old');
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    releaseLifecycle = initQueuePersistenceLifecycle(() => stale);
    saveQueueState(stale, { immediate: true });
    clearPersistedCurrentTrack();
    flushQueueState();
    flushQueueState();
    expect(loadQueueState()?.playQueue).toHaveLength(1);
    expect(loadQueueState()?.currentTrackId).toBeNull();
    expect(loadQueueState()?.currentTimeSeconds).toBe(0);
    expect(loadQueueState()?.wasPlaying).toBe(false);
    saveQueueState(fixture('fresh'), { immediate: true });
    expect(loadQueueState()?.currentTrackId).toBe('fresh');
  });

  it.each(['false', 'throw'] as const)('retains a %s clear-current write even without a prior pending save', (mode) => {
    saveQueueState(fixture('old'), { immediate: true });
    fail = mode;
    clearPersistedCurrentTrack();
    expect(loadQueueState()?.currentTrackId).toBe('old');
    fail = 'none';
    flushQueueState();
    expect(loadQueueState()?.playQueue).toHaveLength(1);
    expect(loadQueueState()?.currentTrackId).toBeNull();
    expect(loadQueueState()?.currentTimeSeconds).toBe(0);
    expect(loadQueueState()?.wasPlaying).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a pending explicitly cleared player stays cleared across later stale getter calls', () => {
    const stale = fixture('pending');
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    releaseLifecycle = initQueuePersistenceLifecycle(() => stale);
    fail = 'false';
    saveQueueState(stale, { immediate: true });
    clearPersistedCurrentTrack();
    fail = 'none';
    flushQueueState();
    flushQueueState();
    expect(loadQueueState()?.playQueue).toHaveLength(1);
    expect(loadQueueState()?.currentTrackId).toBeNull();
  });

  it('refreshes failed lifecycle-only state from a newer getter, but explicit pending retains priority', () => {
    // beforeEach explicitly clears the queue; begin with a fresh ordinary save.
    saveQueueState(fixture('initial'), { immediate: true });
    let current = fixture('old');
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    releaseLifecycle = initQueuePersistenceLifecycle(() => current);
    const attempts = vi.mocked(prefsSetItem).mock.calls.length;
    fail = 'false';
    flushQueueState();
    expect(vi.mocked(prefsSetItem).mock.calls.length).toBe(attempts + 1);
    expect(loadQueueState()?.currentTrackId).toBe('initial');
    current = fixture('new');
    fail = 'none';
    flushQueueState();
    expect(loadQueueState()?.currentTrackId).toBe('new');
    fail = 'false';
    saveQueueState(fixture('explicit'), { immediate: true });
    fail = 'none';
    flushQueueState();
    expect(loadQueueState()?.currentTrackId).toBe('explicit');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('retries both denied queue removals on the next existing flush, without a timer', () => {
    saveQueueState(fixture('old'), { immediate: true });
    vi.mocked(prefsRemoveItem).mockImplementation(() => { throw new Error('Fictional removal denial'); });
    expect(() => clearPersistedQueue()).not.toThrow();
    expect(loadQueueState()?.currentTrackId).toBe('old');
    expect(vi.getTimerCount()).toBe(0);
    vi.mocked(prefsRemoveItem).mockImplementation((key) => { memory.delete(key); });
    flushQueueState();
    expect(loadQueueState()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a failed lifecycle snapshot is discarded when a subsequent getter is available but empty', () => {
    // beforeEach explicitly clears the queue; begin with a fresh ordinary save.
    saveQueueState(fixture('initial'), { immediate: true });
    let current: ReturnType<typeof fixture> | null = fixture('old');
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    releaseLifecycle = initQueuePersistenceLifecycle(() => current);
    const attempts = vi.mocked(prefsSetItem).mock.calls.length;
    fail = 'false';
    flushQueueState();
    expect(vi.mocked(prefsSetItem).mock.calls.length).toBe(attempts + 1);
    expect(loadQueueState()?.currentTrackId).toBe('initial');
    current = { ...fixture('empty'), playQueue: [] };
    fail = 'none';
    flushQueueState();
    expect(loadQueueState()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('a failed full clear cannot delete a later explicit successful queue save', () => {
    saveQueueState(fixture('old'), { immediate: true });
    vi.mocked(prefsRemoveItem).mockImplementation(() => { throw new Error('Fictional removal denial'); });
    clearPersistedQueue();
    saveQueueState(fixture('fresh'), { immediate: true });
    vi.mocked(prefsRemoveItem).mockImplementation((key) => { memory.delete(key); });
    flushQueueState();
    expect(loadQueueState()?.currentTrackId).toBe('fresh');
  });

  it('retains an ordinary saved queue on a boot-time empty getter with no failed lifecycle state', () => {
    saveQueueState(fixture('old'), { immediate: true });
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    releaseLifecycle = initQueuePersistenceLifecycle(() => ({ ...fixture('empty'), playQueue: [] }));
    flushQueueState();
    expect(loadQueueState()?.currentTrackId).toBe('old');
  });

  it.each(['none', 'throw'] as const)('authoritative empty tombstone defeats repeated stale getters after %s removal', (removalMode) => {
    saveQueueState(fixture('stored'), { immediate: true });
    let current = fixture('stale');
    vi.stubGlobal('document', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    releaseLifecycle = initQueuePersistenceLifecycle(() => current);
    fail = 'false';
    flushQueueState();
    current = { ...fixture('empty'), playQueue: [] };
    fail = 'none';
    if (removalMode === 'throw') {
      vi.mocked(prefsRemoveItem).mockImplementation(() => { throw new Error('Fictional removal denial'); });
    }
    flushQueueState();
    current = fixture('stale');
    vi.mocked(prefsRemoveItem).mockImplementation((key) => { memory.delete(key); });
    flushQueueState();
    flushQueueState();
    expect(loadQueueState()).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    current = fixture('fresh');
    saveQueueState(current, { immediate: true });
    flushQueueState();
    expect(loadQueueState()?.currentTrackId).toBe('fresh');
  });
});
