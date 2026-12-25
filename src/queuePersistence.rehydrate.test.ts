import { describe, expect, it, vi } from 'vitest';
import { rehydrateQueueState, type PersistedQueueState } from './queuePersistence';

vi.mock('./prefsStorage', () => ({
  prefsGetItem: vi.fn(),
  prefsSetItem: vi.fn(),
  prefsRemoveItem: vi.fn(),
}));
vi.mock('./lastPlayIntent', () => ({
  discardNonPersistableLastPlayIntent: vi.fn(),
  isPersistablePlayIntent: vi.fn(),
  loadLastPlayIntent: vi.fn(),
}));

const track = (envelopeId: string, title = envelopeId) => ({
  envelopeId,
  title,
  artist: 'Test Artist',
});

const saved = (changes: Partial<PersistedQueueState> = {}): PersistedQueueState => ({
  version: 1,
  savedAt: 1,
  playQueue: [track('a'), track('b')],
  queueIndex: 1,
  shuffleOn: false,
  repeatMode: 'none',
  currentTrackId: 'b',
  currentTimeSeconds: 63,
  wasPlaying: true,
  ...changes,
});

const restore = (state: PersistedQueueState | null) =>
  rehydrateQueueState(state, { lockerEnvelopes: [], playHistory: [] });

describe('queue restore playback position', () => {
  it('preserves position for the exact saved current envelope', () => {
    const b = { ...track('b'), provider: 'local-vault' as const, sourceId: 'b' };
    const state = saved({ playQueue: [track('a'), b], queueIndex: 0 });
    const canonical = { ...b, url: '', durationSeconds: 600, transport: 'element-src' as const };
    expect(rehydrateQueueState(state, { lockerEnvelopes: [canonical], playHistory: [] })).toMatchObject({
      queueIndex: 1,
      currentTrackId: 'b',
      currentTimeSeconds: 63,
      wasPlaying: false,
    });
  });

  it('does not carry an offset from unresolved legacy metadata with no provider or source', () => {
    expect(restore(saved({ queueIndex: 0 }))).toMatchObject({
      queueIndex: 0,
      currentTrackId: 'a',
      currentTimeSeconds: 0,
      wasPlaying: false,
    });
  });

  it('starts a replacement queue at zero when the former playing envelope is absent', () => {
    expect(restore(saved({ currentTrackId: 'former-track' }))).toMatchObject({
      queueIndex: 1,
      currentTrackId: 'b',
      currentTimeSeconds: 0,
      wasPlaying: false,
    });
  });

  it('does not apply a dropped current ref position to another queue item', () => {
    expect(restore(saved({ playQueue: [track('a'), track('b', '')] }))).toMatchObject({
      queueIndex: 0,
      currentTrackId: 'a',
      currentTimeSeconds: 0,
      wasPlaying: false,
    });
  });

  it('does not borrow a position when no current envelope was saved', () => {
    expect(restore(saved({ currentTrackId: null }))).toMatchObject({
      queueIndex: 1,
      currentTrackId: 'b',
      currentTimeSeconds: 0,
      wasPlaying: false,
    });
  });

  it('keeps a valid zero position and leaves empty queues unrestored', () => {
    expect(restore(saved({ currentTimeSeconds: 0 }))).toMatchObject({
      currentTrackId: 'b',
      currentTimeSeconds: 0,
    });
    expect(restore(saved({ playQueue: [] }))).toBeNull();
    expect(restore(null)).toBeNull();
  });
});
