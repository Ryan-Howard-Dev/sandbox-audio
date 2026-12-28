import { describe, expect, it } from 'vitest';
import type { AlbumCollection, AlbumEdition } from './collectionIntelligence';
import type { LockerEntry } from './lockerStorage';
import { sortCollectionsForLocker } from './lockerLibrarySearch';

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
