import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LockerEntry } from './lockerStorage';
import type { MediaEnvelope } from './sandboxLayer1';
import { buildSonicLockerQueue } from './sonicLockerRadio';

const fixture = vi.hoisted(() => ({ rows: [] as LockerEntry[] }));
vi.mock('./lockerStorage', () => ({
  getLockerEntriesSnapshot: () => fixture.rows,
  filterPlayableLockerEntries: (rows: LockerEntry[]) => rows.filter(entry => entry.offlineReady === true),
}));
vi.mock('./play/ensureLockerPlayable', () => ({ envelopeClaimsLocker: () => true }));
vi.mock('./smartPlaylistEngine', () => ({
  lockerEntryToEnvelope: (entry: LockerEntry): MediaEnvelope => ({
    envelopeId: `local-${entry.id}`, sourceId: entry.id, title: entry.title,
    artist: entry.artist, album: entry.albumName, url: 'file://synthetic-metadata-only',
    durationSeconds: 180, provider: 'local-vault', transport: 'element-src',
  }),
}));
vi.mock('./sessionTaste', () => ({ getSessionVector: () => null }));
vi.mock('./tasteScoring', () => ({
  DISQUALIFIED_SCORE: -999,
  explainCandidateScore: () => ({ total: 1, disqualified: false, factors: [] }),
}));
vi.mock('./tasteProfile', () => ({ getTasteProfile: () => ({ updatedAt: 0 }) }));
vi.mock('./sonicAnalysisQueue', () => ({ ensureSonicAnalysisForEnvelope: () => undefined }));
vi.mock('./tasteManifest', () => ({
  canonicalizeTastePayload: () => '', getActiveSonicRecipe: () => null,
  resolveSeedEnvelopeFromRecipe: () => undefined,
}));

function row(id: string, title: string, genre?: string, artist = 'Synthetic Artist'): LockerEntry {
  return { id, title, artist, albumName: 'Synthetic album', genre, durationSeconds: 180,
    url: 'file://synthetic-metadata-only', offlineReady: true } as LockerEntry;
}
function pickIds(genreFilter?: string) {
  return buildSonicLockerQueue(24, undefined, {genreFilter}).map(p => p.envelope.sourceId).sort();
}
describe('Sonic Locker genre chips use locker metadata', () => {
  beforeEach(() => { fixture.rows = []; });
  it('includes tagged tracks despite unrelated display text', () => {
    fixture.rows = [row('a', 'Quiet Day', 'Ambient')];
    expect(pickIds('Ambient')).toEqual(['a']);
  });
  it('excludes genre words in the title or artist when tag differs', () => {
    fixture.rows = [row('a', 'Ambient Day', 'Rock'), row('b', 'Day', 'Jazz', 'Ambient Artist')];
    expect(pickIds('Ambient')).toEqual([]);
  });
  it('normalises genre tag and chip, retaining compound tag matching', () => {
    fixture.rows = [row('a', 'Day', '  Électro-Pop  '), row('b', 'Day', 'Electro Pop / Dance')];
    expect(pickIds('electro-pop')).toEqual(['a','b']);
  });
  it('does not substitute a same-title same-artist sibling genre', () => {
    fixture.rows = [row('a', 'Shared title', 'Rock'), row('b', 'Shared title', 'Jazz')];
    expect(pickIds('Jazz')).toEqual(['b']);
  });
  it('lets blank chip include untagged tracks, but not a selected genre', () => {
    fixture.rows = [row('a', 'Jazz', undefined), row('b','Evening','Jazz')];
    expect(pickIds('  ')).toEqual(['a','b']);
    expect(pickIds('Jazz')).toEqual(['b']);
  });
  it('rejects a punctuation-only selected chip instead of matching everything', () => {
    fixture.rows = [row('a','Day','Jazz'), row('b','Night','Rock')];
    expect(pickIds('---')).toEqual([]);
  });

  it('does not confuse Rap with Trap or Rapcore', () => {
    fixture.rows = [row('a','Day','Rap'),row('b','Day','Trap'),row('c','Day','Rapcore'),row('d','Day','Hip-Hop / Rap')];
    expect(pickIds('Rap')).toEqual(['a','d']);
  });
  it('keeps a complete genre word inside a compound tag without matching partial words', () => {
    fixture.rows = [row('a','Day','Hard Rock'),row('b','Day','Rockabilly'),row('c','Day','Rock & Roll'),row('d','Day','Folk Rock')];
    expect(pickIds('Rock')).toEqual(['a','c','d']);
  });
  it('preserves playable-row filtering and index association across unavailable records', () => {
    fixture.rows = [{...row('x','Day','Jazz'),offlineReady:false},row('a','Day','Rock'),row('b','Day','Jazz')];
    expect(pickIds('Jazz')).toEqual(['b']);
    expect(pickIds()).toEqual(['a','b']);
  });
  it('preserves count cap and explicit local seed even outside the selected genre', () => {
    fixture.rows = [row('a','Day','Jazz'),row('b','Day','Jazz'),row('seed','Night','Rock')];
    const selected = { envelopeId:'local-seed',sourceId:'seed',title:'Night',artist:'Synthetic Artist',url:'file://synthetic-metadata-only',durationSeconds:180,provider:'local-vault',transport:'element-src' } as MediaEnvelope;
    expect(buildSonicLockerQueue(1, selected, {genreFilter:'Jazz'}).map(p => p.envelope.sourceId)).toEqual(['seed']);
  });
  it('preserves unfiltered selection and zero count', () => {
    fixture.rows = [row('a','Day','Jazz'),row('b','Night','Rock')];
    expect(pickIds()).toEqual(['a','b']);
    expect(buildSonicLockerQueue(0).map(p => p.envelope.sourceId)).toEqual([]);
  });
});

