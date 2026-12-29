/**
 * @vitest-environment node
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as lockerStorage from './lockerStorage';
import type { LockerEntry } from './lockerStorage';
import { searchLockerLocalFallback } from './lockerSearch';

function row(id: string, title: string, patch: Partial<LockerEntry> = {}): LockerEntry {
  return {
    id, title, artist: 'Fictional Artist', genre: 'Jazz', albumName: 'Synthetic Album',
    releaseYear: '2024', durationSeconds: 100, url: '', addedAt: 1, ...patch,
  };
}

describe('local Locker search fallback', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('preserves ordered token matches, filters, hit metadata and limits', async () => {
    const first = row('first', 'Spectrum', { albumArtist: 'Compilation Artist' });
    const wrongYear = row('wrong-year', 'Spectrum', { releaseYear: '2020' });
    const second = row('second', 'Spectrum', { albumArtist: 'Compilation Artist' });
    const unmatched = row('unmatched', 'Other');
    vi.spyOn(lockerStorage, 'getLockerEntries').mockResolvedValue([first, wrongYear, unmatched, second]);
    const hits = await searchLockerLocalFallback('  FICTIONAL   spectrum  ', {
      filters: { genre: ' Jazz ', year: '2024', source: ' LOCAL-DEVICE ' },
    });
    expect(hits.map((hit) => hit.envelopeId)).toEqual(['first', 'second']);
    expect(hits[0]).toEqual({
      id: 'first', envelopeId: 'first', hash: 'first', title: 'Spectrum',
      artist: 'Fictional Artist', albumArtist: 'Compilation Artist', album: 'Synthetic Album',
      genre: 'Jazz', year: '2024', source: 'local-device',
    });
    expect((await searchLockerLocalFallback('fictional spectrum', { limit: 1 }))
      .map((hit) => hit.envelopeId)).toEqual(['first']);
    expect(await searchLockerLocalFallback('fictional spectrum', { filters: { lossless: true } }))
      .toEqual([]);
  });

  it('short queries skip the vault and a failed vault read returns no results', async () => {
    const read = vi.spyOn(lockerStorage, 'getLockerEntries').mockRejectedValue(new Error('fixture'));
    expect(await searchLockerLocalFallback(' a ')).toEqual([]);
    expect(read).not.toHaveBeenCalled();
    expect(await searchLockerLocalFallback('fictional spectrum')).toEqual([]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('does not tokenize the same query again for every nonmatching locker row', async () => {
    const query = 'isolated-regression-token absent-spectrum';
    const rows = Array.from({ length: 2000 }, (_, i) => row(String(i), 'Fixture ' + i));
    vi.spyOn(lockerStorage, 'getLockerEntries').mockResolvedValue(rows);
    const split = vi.spyOn(String.prototype, 'split');
    let hits: Awaited<ReturnType<typeof searchLockerLocalFallback>>;
    let querySplits: number;
    try {
      hits = await searchLockerLocalFallback(query);
      querySplits = split.mock.contexts.filter((context) => String(context) === query).length;
    } finally {
      split.mockRestore();
    }
    expect(hits).toEqual([]);
    // One tokenization or a future implementation that avoids splitting altogether is valid.
    expect(querySplits).toBeLessThanOrEqual(1);
  });
});
