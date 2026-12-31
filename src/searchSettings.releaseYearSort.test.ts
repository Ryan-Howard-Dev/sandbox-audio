import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseReleaseYear, sortByReleaseYear } from './searchSettings';

afterEach(() => vi.restoreAllMocks());

describe('release year catalogue sort', () => {
  it('preserves original parse rules, numeric titles, stable duplicates and identities', () => {
    const duplicate = { releaseYear: '2025-01', title: 'Disc 2' };
    const same = { ...duplicate };
    const old = { releaseYear: '2024', title: 'Disc 1' };
    const newer = { releaseYear: '2025', title: 'Disc 10' };
    const empty = {};
    const input = [newer, duplicate, old, same, duplicate, empty];
    const snapshot = [...input];
    const sorted = sortByReleaseYear(input, 'newest');
    expect(sorted).toEqual([duplicate, same, duplicate, newer, old, empty]);
    expect(sorted[0]).toBe(duplicate);
    expect(sorted[1]).toBe(same);
    expect(sorted[2]).toBe(duplicate);
    expect(sortByReleaseYear(input, 'oldest')).toEqual([empty, old, duplicate, same, duplicate, newer]);
    expect(input).toEqual(snapshot);
    expect(sorted).not.toBe(input);
    expect(parseReleaseYear('20xx')).toBe(20);
    expect(parseReleaseYear('invalid')).toBe(0);
  });

  it('returns copied empty and singleton collections without reading sort fields', () => {
    const empty: {releaseYear?: string; title?: string}[] = [];
    const single = [{get releaseYear(): string { throw Error('not needed'); }}];
    expect(sortByReleaseYear(empty, 'newest')).not.toBe(empty);
    const sorted = sortByReleaseYear(single, 'newest');
    expect(sorted).not.toBe(single);
    expect(sorted[0]).toBe(single[0]);
  });

  it('reads keys once and reuses one current-locale numeric collator for tied comparisons', () => {
    let yearReads = 0, titleReads = 0;
    const input = Array.from({length: 200}, (_, i) => ({
      id: i,
      get releaseYear() { yearReads++; return String(2020 + (i % 3)); },
      get title() { titleReads++; return 'Disc ' + ((i * 53) % 200); },
    }));
    const oldCompare = vi.spyOn(String.prototype, 'localeCompare');
    const original = Intl.Collator;
    let creations = 0;
    // A callable constructor wrapper returns the actual Intl.Collator.
    const Collator = function (...args: ConstructorParameters<typeof Intl.Collator>) {
      creations++;
      return new original(...args);
    } as unknown as typeof Intl.Collator;
    vi.stubGlobal('Intl', { ...Intl, Collator });
    try {
      expect(sortByReleaseYear(input, 'newest')).toHaveLength(200);
      expect(yearReads).toBe(200);
      expect(titleReads).toBe(200);
      expect(creations).toBe(1);
      expect(oldCompare).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
