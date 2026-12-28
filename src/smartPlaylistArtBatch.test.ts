import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LockerEntry } from './lockerStorage';

const state = vi.hoisted(() => ({
  snapshot: null as LockerEntry[] | null,
  keys: 0,
  artCalls: 0,
}));
vi.mock('./lockerStorage', () => {
  const key = (entry: LockerEntry): string | null => {
    state.keys++;
    return entry.albumName ? entry.albumName + '::' + entry.artist : null;
  };
  return {
    getLockerEntriesSnapshot: () => state.snapshot,
    lockerAlbumGroupKey: key,
    resolveLockerEntryGroupArt: (entry: LockerEntry, pool?: LockerEntry[]) => {
      state.artCalls++;
      const rows = pool ?? state.snapshot;
      if (!rows?.length) return entry.albumArt;
      const k = key(entry);
      if (!k) return entry.albumArt;
      return rows.filter(row => key(row) === k).find(row => row.albumArt)?.albumArt;
    },
  };
});
vi.mock('./collectionIntelligence', () => ({ buildAlbumCollections: () => [], resolvePreferredEdition: () => undefined }));
vi.mock('./playlistAiPrompt', () => ({ matchesAiPrompt: () => false, scoreAiPromptMatch: () => 0 }));
vi.mock('./tasteProfile', () => ({ getSmartPlaylistRating: () => 0, scoreTrackForTaste: () => 0 }));
import { lockerEntryToEnvelope, resolveEnvelopeIdsToTracks } from './smartPlaylistEngine';

function fixture(n: number): LockerEntry[] {
  return Array.from({length: n}, (_, i) => ({
    id: String(i), title: 'Fictional track ' + i, artist: 'Fictional artist',
    albumName: 'Group ' + Math.floor(i / 20),
    albumArt: 'https://example.invalid/art/' + Math.floor(i / 20),
    genre: 'Fictional', durationSeconds: 120, url: '', addedAt: i,
  }));
}
beforeEach(() => { state.keys = 0; state.artCalls = 0; state.snapshot = null; });
describe('smart playlist group artwork batch', () => {
  it('returns exactly the wrapper envelopes and reduces group scans', () => {
    const entries = fixture(1000);
    state.snapshot = entries;
    const expected = entries.map(lockerEntryToEnvelope);
    expect(state.artCalls).toBe(1000);
    expect(state.keys).toBe(1001000);
    state.keys = 0; state.artCalls = 0;
    expect(resolveEnvelopeIdsToTracks(entries.map(e => 'local-' + e.id), entries)).toEqual(expected);
    expect(state.artCalls).toBe(50);
    expect(state.keys).toBe(3050);
  });
  it('retains order, raw aliases, duplicate exact IDs and missing IDs', () => {
    const rows = fixture(3); state.snapshot = rows;
    expect(resolveEnvelopeIdsToTracks(['local-2','0','local-0','local-2','missing',''], rows))
      .toEqual([rows[2], rows[0], rows[0]].map(lockerEntryToEnvelope));
  });
  it('falls back for missing groups, unkeyed rows, and no snapshot', () => {
    const rows = fixture(3);
    rows[1] = {...rows[1], albumName: 'Not in snapshot'};
    rows[2] = {...rows[2], albumName: undefined};
    for (const snapshot of [[rows[0]!], [], null]) {
      state.snapshot = snapshot;
      expect(resolveEnvelopeIdsToTracks(rows.map(e => e.id), rows)).toEqual(rows.map(lockerEntryToEnvelope));
    }
  });
});
