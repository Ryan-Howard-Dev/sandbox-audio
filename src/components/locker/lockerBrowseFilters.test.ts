import { describe, expect, it } from 'vitest';
import {
  filterCollectionsByBrowseFilter,
  filterTracksByBrowseFilter,
  isLockerEntryDownloaded,
  isLockerTrackSynced,
} from './lockerBrowseFilters';
import type { AlbumCollection } from '../../collectionIntelligence';
import type { LockerEntry } from '../../lockerStorage';

const entry = (id: string, url: string, offlineReady?: boolean): LockerEntry => ({
  id,
  title: `Track ${id}`,
  artist: 'Artist',
  genre: '',
  durationSeconds: 180,
  url,
  addedAt: 1,
  ...(offlineReady !== undefined ? { offlineReady } : {}),
});

const collection = (key: string, trackIds: string[], urls: string[]): AlbumCollection => ({
  key,
  releaseGroupId: null,
  title: 'Album',
  displayName: 'Album',
  artist: 'Artist',
  editionCount: 1,
  duplicateAlbumCount: 0,
  totalTracks: trackIds.length,
  preferredEditionKey: `${key}::Artist`,
  editions: [
    {
      key: `${key}::Artist`,
      name: key,
      displayName: 'Album',
      label: 'Original',
      kind: 'original',
      trackCount: trackIds.length,
      duplicateTrackCopies: 0,
      tracks: trackIds.map((id, i) => entry(id, urls[i] ?? '')),
      releaseGroupId: null,
    },
  ],
});

describe('lockerBrowseFilters', () => {
  it('detects downloaded blob URLs', () => {
    expect(isLockerEntryDownloaded(entry('1', 'blob:http://local/abc', true))).toBe(true);
    expect(isLockerEntryDownloaded(entry('1', 'blob:http://local/abc'))).toBe(false);
    expect(isLockerEntryDownloaded(entry('2', ''))).toBe(false);
    expect(isLockerEntryDownloaded({ ...entry('3', 'content://locker/x'), offlineReady: true })).toBe(true);
  });

  it('filters downloaded collections', () => {
    const cols = [
      collection('a', ['1'], ['content://locker/a']),
      collection('b', ['2'], ['']),
    ];
    cols[0].editions[0].tracks[0] = { ...cols[0].editions[0].tracks[0], offlineReady: true };
    const result = filterCollectionsByBrowseFilter(cols, 'downloaded', {}, (c) => c.editions[0]);
    expect(result).toHaveLength(1);
    expect(result[0].key).toBe('a');
  });

  it('filters synced tracks', () => {
    const cols = [collection('album', ['1', '2'], ['blob:a', 'blob:b'])];
    const syncFlags = { 'album::Artist': true };
    expect(isLockerTrackSynced(entry('1', 'blob:a'), cols, syncFlags)).toBe(true);
    const tracks = filterTracksByBrowseFilter(
      cols[0].editions[0].tracks,
      'synced',
      cols,
      syncFlags,
    );
    expect(tracks).toHaveLength(2);
  });
});

describe('synced Locker track filtering', () => {
  const a = entry('a', '', true);
  const b = entry('b', 'blob:b', false);
  const repeat = { ...a, title: 'Repeated a' };
  const c = entry('c', 'content://synthetic/locker/c');
  const d = entry('d', 'blob:d');
  const missing = entry('missing', '');
  const primary = collection('album', ['a', 'b'], ['', '']).editions[0];
  const secondary = collection('secondary', ['a', 'c'], ['', '']).editions[0];
  const album = { ...collection('album', ['a', 'b'], ['', '']), editions: [primary, secondary], editionCount: 2 };
  const other = collection('other', ['d'], ['']);
  const cols = [album, other];
  const tracks = [a, b, repeat, c, d, missing];

  type Case = [string, LockerEntry[], Parameters<typeof filterTracksByBrowseFilter>[1],
    AlbumCollection[], Record<string, boolean>, LockerEntry[]];
  const cases: Case[] = [
    ['secondary edition flag includes both repeated input occurrences', tracks, 'synced', cols,
      { [secondary.key]: true }, [a, repeat, c]],
    ['collection flag includes all of its editions', tracks, 'synced', cols,
      { [album.key]: true }, [a, b, repeat, c]],
    ['false collection flag does not override true edition flag', tracks, 'synced', cols,
      { [album.key]: false, [secondary.key]: true }, [a, repeat, c]],
    ['true collection flag does not require true edition flag', tracks, 'synced', cols,
      { [album.key]: true, [secondary.key]: false }, [a, b, repeat, c]],
    ['a later synced collection matches an ID also found in an unsynced collection', tracks, 'synced',
      [...cols, collection('late', ['a', 'd'], ['', ''])], { late: true }, [a, repeat, d]],
    ['tracks retain input ordering rather than edition ordering', [c, repeat, b, a], 'synced',
      cols, { [album.key]: true }, [c, repeat, b, a]],
    ['all flags absent or false selects nothing', tracks, 'synced', cols,
      { [album.key]: false, [primary.key]: false }, []],
    ['empty collections cannot match tracks', tracks, 'synced', [], { [album.key]: true }, []],
    ['empty tracks produces no rows', [], 'synced', cols, { [album.key]: true }, []],
    ['downloaded mode ignores sync flags and keeps actual-ready/content rows', tracks, 'downloaded',
      cols, { [other.key]: true }, [a, repeat, c]],
    ['all mode returns all input identities', tracks, 'all', cols, {}, tracks],
    ['artists mode returns all input identities', tracks, 'artists', cols, {}, tracks],
  ];

  it.each(cases)('%s', (_name, input, filter, collections, flags, expected) => {
    const result = filterTracksByBrowseFilter(input, filter, collections, flags);
    expect(result).toEqual(expected);
    result.forEach((track, index) => expect(track).toBe(expected[index]));
    if (filter === 'synced') {
      expect(result).toEqual(input.filter((track) => isLockerTrackSynced(track, collections, flags)));
    }
    if (filter === 'all' || filter === 'artists') expect(result).toBe(input);
  });

  it('reads track identities once per input row and synced edition row', () => {
    const count = 400;
    let reads = 0;
    const input = Array.from({ length: count }, (_, i) => {
      const track = entry(String(i), '');
      Object.defineProperty(track, 'id', { get() { reads++; return String(i); } });
      return track;
    });
    const cols = Array.from({ length: count / 20 }, (_, i) => {
      const col = collection('batch-' + i, [], []);
      col.editions[0].tracks = input.slice(i * 20, (i + 1) * 20);
      return col;
    });
    const flags = Object.fromEntries(cols.filter((_, i) => i % 2 === 0).map((col) => [col.key, true]));
    const result = filterTracksByBrowseFilter(input, 'synced', cols, flags);
    expect(result).toHaveLength(count / 2);
    expect(reads).toBeLessThanOrEqual(count + count / 2);
  });
});
