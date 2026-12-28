import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LockerEntry } from './lockerStorage';
import type { MediaEnvelope } from './sandboxLayer1';
import type { StoredPlaylist } from './playlistStorage';

const state = vi.hoisted(() => ({
  playlists: [] as StoredPlaylist[],
  liked: [] as Array<{ envelope: MediaEnvelope; likedAt: number }>,
  feedback: {} as Record<string, 'like' | 'dislike'>,
  writes: [] as unknown[],
}));
const roundTrip = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

vi.mock('./playlistStorage', () => ({
  loadPlaylists: () => roundTrip(state.playlists),
  savePlaylists: (rows: StoredPlaylist[], options: unknown) => {
    state.playlists = roundTrip(rows);
    state.writes.push(options);
  },
}));
vi.mock('./likedEnvelopes', () => ({
  getAllLikedEnvelopeEntries: () => roundTrip(state.liked),
  removeLikedEnvelope: vi.fn(),
  saveLikedEnvelope: vi.fn(),
  touchLikedEnvelope: vi.fn(),
}));
vi.mock('./tasteProfile', () => ({
  getTasteProfile: () => ({ explicitFeedback: { ...state.feedback } }),
}));
// Isolate this unit from unrelated smart-playlist and vault dependencies;
// the extracted-source control separately runs the actual pinned converter.
vi.mock('./smartPlaylistEngine', () => ({
  lockerEntryToEnvelope: (row: LockerEntry): MediaEnvelope => ({
    envelopeId: `local-${row.id}`,
    title: row.title,
    artist: row.artist,
    album: row.albumName,
    url: row.url,
    durationSeconds: row.durationSeconds || 210,
    provider: 'local-vault',
    transport: 'element-src',
    sourceId: row.id,
    artworkUrl: row.albumArt,
    releaseYear: row.releaseYear,
    bitrateKbps: row.bitrateKbps,
  }),
}));

import { LIKED_PLAYLIST_ID, syncLikedPlaylist } from './likedPlaylist';

const row = (changes: Partial<LockerEntry> = {}): LockerEntry => ({
  id: '1', title: 'Fictional title', artist: 'Fictional artist', genre: 'Local',
  durationSeconds: 100, url: '', offlineReady: true, addedAt: 1, ...changes,
});
const fallback: MediaEnvelope = {
  envelopeId: 'local-1', title: 'Old title', artist: 'Old artist',
  url: 'file:///old-fixture', durationSeconds: 90, provider: 'local-vault',
  transport: 'element-src', sourceId: '1',
};
const prior: StoredPlaylist = {
  id: 'system-liked', name: 'Liked', description: 'Tracks and episodes you thumbs-upped', tracks: [fallback], updatedAt: 1,
};
const tracks = (rows: StoredPlaylist[]) =>
  rows.find((p) => p.id === LIKED_PLAYLIST_ID)!.tracks;

beforeEach(() => {
  state.playlists = [];
  state.liked = [];
  state.feedback = { 'local-1': 'like' };
  state.writes = [];
});

function existingFallback() {
  state.playlists = roundTrip([prior]);
  state.liked = [{ envelope: roundTrip(fallback), likedAt: 1 }];
}

function refresh(entry: LockerEntry, expectedTitle: string | null, expectedUrl?: string) {
  const actual = tracks(syncLikedPlaylist([entry]));
  if (expectedTitle === null) expect(actual).toEqual([]);
  else {
    expect(actual).toHaveLength(1);
    expect(actual[0]).toMatchObject({ envelopeId: 'local-1', title: expectedTitle, url: expectedUrl });
  }
  const before = state.writes.length;
  expect(tracks(syncLikedPlaylist([entry]))).toEqual(actual);
  expect(state.writes).toHaveLength(before);
  expect(state.writes.every((v) => JSON.stringify(v) === JSON.stringify({ skipSync: true }))).toBe(true);
}

describe('Liked playlist local metadata refresh', () => {
  it('includes verified URL-empty offline row without a saved envelope', () =>
    refresh(row(), 'Fictional title', ''));
  it('prefers verified URL-empty local row over stale saved metadata', () => {
    existingFallback(); refresh(row(), 'Fictional title', '');
    expect(tracks(state.playlists)[0]?.artist).toBe('Fictional artist');
  });
  it('updates same envelope id after actual scalar metadata changes', () => {
    existingFallback();
    refresh(row({ url: 'file:///new-fixture', title: 'Corrected title',
      albumName: 'Fictional album', bitrateKbps: 128 }), 'Corrected title','file:///new-fixture');
    expect(tracks(state.playlists)[0]).toMatchObject({ album: 'Fictional album', bitrateKbps: 128 });
  });
  it('retains stored fallback when URL-empty offline readiness is not verified', () => {
    existingFallback(); refresh(row({ offlineReady: false }), 'Old title', 'file:///old-fixture');
  });
  it('keeps unresolved URL-empty row without fallback out', () =>
    refresh(row({ offlineReady: false }), null));
  it('includes ordinary populated-url local row', () =>
    refresh(row({ url: 'file:///fictional-fixture' }), 'Fictional title','file:///fictional-fixture'));
});
