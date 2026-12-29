import { describe, expect, it } from 'vitest';
import type { AlbumCollection, AlbumEdition } from './collectionIntelligence';
import type { LockerEntry } from './lockerStorage';
import { filterCollectionsByLibraryQuery, sortCollectionsForLocker } from './lockerLibrarySearch';

function edition(key: string, dates: number[]): AlbumEdition {
  return {
    key, name: key, displayName: key, label: key, kind: 'original',
    trackCount: dates.length, duplicateTrackCopies: 0, releaseGroupId: null,
    tracks: dates.map((addedAt) => ({ addedAt }) as LockerEntry),
  };
}

function collection(key: string, dates: number[], otherDates: number[] = []): AlbumCollection {
  const primary = edition(key + '-primary', dates);
  const other = edition(key + '-other', otherDates);
  return {
    key, releaseGroupId: null, title: key, displayName: key, artist: key,
    editions: [primary, other], editionCount: 2, duplicateAlbumCount: 0,
    totalTracks: dates.length + otherDates.length, preferredEditionKey: primary.key,
  };
}

describe('locker library added-date sorting', () => {
  it('uses the most recent preferred-edition track, stable ties and zero floor', () => {
    const old = collection('old', [1, 2], [999]);
    const first = collection('first', [10, 3]);
    const second = collection('second', [4, 10]);
    const empty = collection('empty', []);
    const negative = collection('negative', [-2, -4]);
    const input = [old, first, empty, second, negative];
    const output = sortCollectionsForLocker(input, 'added', (c) => c.editions[0]);
    expect(output).toEqual([first, second, old, empty, negative]);
    expect(output[0]).toBe(first);
    expect(input).toEqual([old, first, empty, second, negative]);
    expect(output).not.toBe(input);
    expect(sortCollectionsForLocker(input, 'added', (c) => c.editions[1])[0]).toBe(old);
  });

  it('resolves preferred edition exactly once per collection and reads each timestamp once', () => {
    let preferredCalls = 0;
    let trackReads = 0;
    const input = Array.from({ length: 90 }, (_, index) => {
      const dates = Array.from({ length: 15 }, (_, j) => (index * 137 + j * 23) % 997);
      const c = collection(String(index), dates);
      c.editions[0].tracks.forEach((track) => {
        const value = track.addedAt;
        Object.defineProperty(track, 'addedAt', { get() { trackReads++; return value; } });
      });
      return c;
    });
    const result = sortCollectionsForLocker(input, 'added', (c) => {
      preferredCalls++;
      return c.editions[0];
    });
    expect(result).toHaveLength(input.length);
    expect(preferredCalls).toBe(input.length);
    expect(trackReads).toBe(input.length * 15);
  });

  it('does not resolve editions for empty/singleton or text sort', () => {
    const a = collection('a', [1]);
    const b = collection('b', [2]);
    const select = (): never => { throw new Error('unnecessary preferred edition'); };
    expect(sortCollectionsForLocker([], 'added', select)).toEqual([]);
    expect(sortCollectionsForLocker([b], 'added', select)).toEqual([b]);
    expect(sortCollectionsForLocker([b, a], 'title', select)).toEqual([a, b]);
    expect(sortCollectionsForLocker([b, a], 'artist', select)).toEqual([a, b]);
  });
});

describe('locker library collection filtering', () => {
  it('checks only preferred edition and preserves matching rows and short query identity', () => {
    const a = collection('Alpha', [1, 2]);
    const b = collection('Beta', [1], [1]);
    const c = collection('Gamma', [1]);
    Object.assign(a.editions[0].tracks[0], { title: 'Needle', artist: 'Fixture Artist', albumArtist: 'Fixture Artist' });
    Object.assign(b.editions[1].tracks[0], { title: 'Needle', artist: 'Fixture Artist', albumArtist: 'Fixture Artist' });
    Object.assign(c.editions[0].tracks[0], { albumArtist: 'Needle' });
    const input = [a, b, c];
    const select = (x: AlbumCollection) => x.editions[0];
    expect(filterCollectionsByLibraryQuery(input, ' NEEDLE ', select)).toEqual([a, c]);
    expect(filterCollectionsByLibraryQuery(input, 'needle', x => x.editions[1])).toEqual([b]);
    expect(filterCollectionsByLibraryQuery(input.slice(0, 1), 'alpha', () => { throw new Error('early match'); })[0]).toBe(a);
    expect(filterCollectionsByLibraryQuery(input, ' n ', () => { throw new Error('short query'); })).toBe(input);
    expect(input).toEqual([a, b, c]);
  });
  it('reads each queried album-artist tag at most once and stops on first match', () => {
    const n = 300, size = 20;
    let reads = 0, selects = 0;
    const input = Array.from({ length: n }, (_, i) => {
      const c = collection('group-' + i, Array.from({ length: size }, () => 1));
      c.editions[0].tracks.forEach((track, j) => {
        Object.assign(track, { title: j === 0 ? 'Needle' : 'Other', artist: 'Fixture Artist' });
        Object.defineProperty(track, 'albumArtist', { get() { reads++; return 'Fixture Band'; } });
      });
      return c;
    });
    const result = filterCollectionsByLibraryQuery(input, 'needle', c => { selects++; return c.editions[0]; });
    expect(result).toEqual(input);
    expect(selects).toBe(n);
    expect(reads).toBe(n);
  });
});
