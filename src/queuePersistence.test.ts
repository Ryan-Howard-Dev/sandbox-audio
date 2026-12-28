/**
 * @vitest-environment node
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaEnvelope } from './sandboxLayer1';
import {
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
