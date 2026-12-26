import { describe, expect, it } from 'vitest';
import en from '../../i18n/locales/en.json';
import { buildSettingsSearchIndex, filterSettingsSearch } from './settingsSearchIndex';

function translate(key: string): string {
  let value: unknown = en;
  for (const part of key.split('.')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, part)) return key;
    value = (value as Record<string, unknown>)[part];
  }
  return typeof value === 'string' ? value : key;
}

const index = buildSettingsSearchIndex(translate);
const ids = (query: string) => filterSettingsSearch(index, query).map((item) => item.id);

describe('settings search finds non-contiguous query terms', () => {
  it.each(['font size', 'font   size', 'Size FONT'])('finds typography for "%s"', (query) => {
    expect(ids(query)).toContain('architect-typography');
  });

  it('finds keyboard shortcuts across separate keywords', () => {
    expect(ids('keyboard hotkeys')).toContain('architect-shortcuts');
  });

  it('retains ordinary single terms and exact phrase matches', () => {
    expect(ids('readability')).toEqual(['architect-typography']);
    expect(ids('gapless')).toEqual(['cat-playback', 'playback-gapless', 'playback-crossfade']);
    expect(ids('text size')).toContain('architect-typography');
  });

  it('requires every supplied term and keeps blank queries empty', () => {
    expect(ids('font nonsense-missing')).toEqual([]);
    expect(ids('')).toEqual([]);
    expect(ids('   ')).toEqual([]);
  });
});
