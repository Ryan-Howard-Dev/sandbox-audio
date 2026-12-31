import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readSupportingOpenVinylTone } from './useSupportingOpenVinylTone';

const KEY = 'sandbox_theme_tone';
function memoryStorage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    key(index) { return [...values.keys()][index] ?? null; },
    getItem(key) { return values.get(key) ?? null; },
    setItem(key, value) { values.set(key, value); },
    removeItem(key) { values.delete(key); },
    clear() { values.clear(); },
  };
}
describe('supporting Open Vinyl theme admission (read-only)', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memoryStorage());
    vi.stubGlobal('sessionStorage', memoryStorage());
  });
  afterEach(() => vi.unstubAllGlobals());
  it.each([
    [null, 'auto'],
    ['Focus', 'auto'],
    ['Light Canvas', 'day'],
    ['HC Terminal', undefined],
    ['Custom CSS', undefined],
    ['Custom Override', undefined],
    ['Blood Orange', undefined],
    ['Blood Moon', undefined],
    ['Tactical Midnight', undefined],
    ['unknown', undefined],
  ])('reads %s as %s without changing the saved value', (tone, expected) => {
    if (tone !== null) localStorage.setItem(KEY, tone);
    expect(readSupportingOpenVinylTone()).toBe(expected);
    expect(localStorage.getItem(KEY)).toBe(tone);
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });
  it('reads session preference when persistence disabled and preserves local fallback', () => {
    localStorage.setItem('sandbox_data_persistence', 'false');
    localStorage.setItem(KEY, 'HC Terminal');
    sessionStorage.setItem(KEY, 'Light Canvas');
    expect(readSupportingOpenVinylTone()).toBe('day');
    expect(localStorage.getItem(KEY)).toBe('HC Terminal');
    expect(sessionStorage.getItem(KEY)).toBe('Light Canvas');
    sessionStorage.removeItem(KEY);
    expect(readSupportingOpenVinylTone()).toBeUndefined();
    expect(sessionStorage.getItem(KEY)).toBeNull();
  });
  it('does not write when storage read access is denied', () => {
    const write = vi.fn();
    vi.stubGlobal('localStorage', {
      getItem: () => { throw new Error('denied'); },
      setItem: write,
      removeItem: write,
    });
    expect(readSupportingOpenVinylTone()).toBe('auto');
    expect(write).not.toHaveBeenCalled();
  });
});
