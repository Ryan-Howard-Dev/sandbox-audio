/**
 * @vitest-environment node
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaEnvelope } from './sandboxLayer1';
import { createPlaylistWithTracks, loadPlaylists, reorderPlaylistTracks, savePlaylists } from './playlistStorage';

const { unexpected } = vi.hoisted(() => ({
  unexpected: () => { throw new Error('Unrelated runtime dependency invoked'); },
}));
vi.mock('./playHistory', () => ({ getSmartPlaylistPlayHistory: unexpected }));
vi.mock('./smartPlaylistEngine', () => ({
  applyBuiltInParam: unexpected,
  coreBuiltInPlaylistId: unexpected,
  CORE_BUILTIN_SMART_PLAYLIST_IDS: [],
  evaluateSmartPlaylistTracks: unexpected,
  getBuiltInPreset: unexpected,
}));
vi.mock('./fetchWithTimeout', () => ({ fetchWithTimeout: unexpected }));
vi.mock('./platformEnv', () => ({ isAndroid: () => false }));
vi.mock('./playlistMetadataClient', () => ({
  fetchClientPlaylistMetadata: unexpected,
  mapClientMetadataToExternal: unexpected,
}));
vi.mock('./tier34/client', () => ({ getTier34BaseUrl: unexpected }));

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
const track = (envelopeId: string, title: string): MediaEnvelope => ({
  envelopeId, title, artist: 'Fictional', sourceId: envelopeId,
  provider: 'local-vault', durationSeconds: 120, url: '', transport: 'element-src',
});
const a = track('a', 'A first');
const repeat = track('a', 'A repeat');
const b = track('b', 'B');
const c = track('c', 'C');

describe('manual playlist reorder preserves track occurrences', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    Object.defineProperty(globalThis, 'window', {
      configurable: true, writable: true, value: { dispatchEvent: () => true },
    });
  });
  afterEach(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });

  type Case = [string, MediaEnvelope[], string[], string[], boolean, boolean];
  const cases: Case[] = [
    ['full reorder with repeated ID', [a, b, repeat, c], ['c', 'a', 'a', 'b'], ['C', 'A first', 'A repeat', 'B'], false, false],
    ['partial reorder retains unmatched occurrence', [a, b, repeat, c], ['b', 'a'], ['B', 'A first', 'A repeat', 'C'], false, false],
    ['excess occurrences and unknown IDs are ignored', [a, b, repeat, c], ['a', 'a', 'a', 'missing', 'c'], ['A first', 'A repeat', 'C', 'B'], false, false],
    ['identical repeated order is a no-op', [a, b, repeat], ['a', 'b', 'a'], ['A first', 'B', 'A repeat'], false, true],
    ['unique ID partial order stays compatible', [a, b, c], ['c', 'a'], ['C', 'A first', 'B'], false, false],
    ['smart playlist track cache remains unchanged', [a, b, repeat], ['b', 'a', 'a'], ['A first', 'B', 'A repeat'], true, true],
  ];
  it.each(cases)('%s', (_name, original, order, expected, smart, noOp) => {
    const created = createPlaylistWithTracks('Fictional playlist', original);
    savePlaylists([{ ...created, updatedAt: 1, ...(smart ? { type: 'smart' as const } : {}) }]);
    expect(loadPlaylists()[0].tracks).toEqual(original);
    const result = reorderPlaylistTracks(created.id, order)[0];
    const reloaded = loadPlaylists()[0];
    expect(reloaded.tracks.map((entry) => entry.title)).toEqual(expected);
    expect(result.tracks).toEqual(reloaded.tracks);
    expect(reloaded.tracks.length).toBe(original.length);
    if (noOp) expect(result.updatedAt).toBe(1);
  });
});
