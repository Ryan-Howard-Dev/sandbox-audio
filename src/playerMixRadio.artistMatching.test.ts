import { describe, expect, it, vi } from 'vitest';
import type { LockerEntry } from './lockerStorage';
import type { MediaEnvelope } from './sandboxLayer1';
import { buildArtistMix, buildSessionContinuationCandidates } from './playerMixRadio';

const fixture = vi.hoisted(() => ({ entries: [] as LockerEntry[] }));
vi.mock('./lockerStorage', () => ({ getLockerEntriesSnapshot: () => fixture.entries }));
// Keep this matching suite independent of the full collection graph; the synthetic
// fixture strings follow the same normalisation contract.
vi.mock('./collectionIntelligence', () => ({
  normalizeIdentityKey: (value: string) => (value ?? '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' '),
}));
vi.mock('./smartPlaylistEngine', () => ({
  lockerEntryToEnvelope: (entry: LockerEntry): MediaEnvelope => ({
    envelopeId: 'local-' + entry.id, title: entry.title, artist: entry.artist,
    album: entry.albumName, url: entry.url, durationSeconds: entry.durationSeconds,
    provider: 'local-vault', transport: 'element-src', sourceId: entry.id,
  }),
}));
vi.mock('./sessionTaste', () => ({ getSessionVector: () => null }));
vi.mock('./tasteScoring', () => ({ DISQUALIFIED_SCORE: -1000, scoreCandidateForSession: () => 1 }));
vi.mock('./tasteProfile', () => ({
  getTasteProfile: () => ({}), isNewArtistTrack: () => false, scoreTrackForTaste: () => 1,
}));
vi.mock('./sonicAnalysisQueue', () => ({ ensureSonicAnalysisForEnvelope: () => undefined }));
vi.mock('./sonicReorderPolicy', () => ({
  analyzePlaylistSonicCoverage: () => ({ detail: 'none' }), reorderTracksBySonicPath: (tracks: unknown) => tracks,
}));
vi.mock('./acquisitionPipeline', () => ({ acquireSearchHit: vi.fn() }));
vi.mock('./downloadQueue', () => ({ enqueueDownloadJob: vi.fn(), initJobTracks: vi.fn() }));
vi.mock('./lastfmSimilar', () => ({
  getLastFmSimilarTracks: vi.fn(), getSimilarArtistsBest: vi.fn(), isLastFmSimilarAvailable: () => false,
}));
vi.mock('./searchCatalog', () => ({
  fetchArtistTopTracks: async () => [],
  fetchSearchCatalog: vi.fn(),
}));

function row(id: string, artist: string, albumArtist?: string, title = id, genre = ''): LockerEntry {
  return { id, artist, albumArtist, title, genre, durationSeconds: 180, url: 'blob:synthetic/' + id, addedAt: 1 };
}
function seed(artist = 'Example Ensemble', title = 'Starting song'): MediaEnvelope {
  return {
    envelopeId: 'seed', artist, title, url: 'blob:synthetic/seed',
    durationSeconds: 180, provider: 'local-vault', transport: 'element-src', sourceId: 'seed',
  };
}
function continuation(exclude = new Set<string>(), artist = 'Example Ensemble', title = 'Starting song'): string[] {
  const output = buildSessionContinuationCandidates(seed(artist, title), exclude, 50);
  return output.map((item) => item.sourceId).sort();
}

describe('local artist mix matching requires actual artist metadata', () => {
  it('does not treat an omitted album artist as matching every requested artist', () => {
    fixture.entries = [row('wrong', 'Other Group'), row('right', 'Example Ensemble')];
    expect(continuation()).toEqual(['right']);
  });
  it('does not treat empty, whitespace, or punctuation-only album artists as matches', () => {
    fixture.entries = [
      row('empty', 'Other Group', ''), row('spaces', 'Other Group', '  '),
      row('punctuation', 'Other Group', '!!!'), row('right', 'Example Ensemble', ''),
    ];
    expect(continuation()).toEqual(['right']);
  });
  it('retains real track-artist and album-artist matches, including existing substring matches', () => {
    fixture.entries = [
      row('track', 'Example Ensemble', 'Another Ensemble'),
      row('album', 'Guest Player', 'Example Ensemble'),
      row('featured', 'Example Ensemble feat. Guest', ''),
      row('wrong', 'Other Group', 'Another Ensemble'),
    ];
    expect(continuation()).toEqual(['album', 'featured', 'track']);
  });
  it('keeps exclusion checks for genuine matches', () => {
    fixture.entries = [row('skip', 'Example Ensemble'), row('keep', 'Example Ensemble')];
    expect(continuation(new Set(['local-skip']))).toEqual(['keep']);
  });
  it('does not choose another artist’s same-title release as the genre seed', () => {
    fixture.entries = [
      row('wrong-seed', 'Other Group', undefined, 'Starting song', 'Rock'),
      row('correct-seed', 'Example Ensemble', undefined, 'Starting song', 'Jazz'),
      row('rock', 'Rock Group', 'Rock Group', 'Rock cut', 'Rock'),
      row('jazz', 'Jazz Group', 'Jazz Group', 'Jazz cut', 'Jazz'),
    ];
    expect(continuation()).toEqual(['jazz']);
  });
  it('returns only the seed and actual local artist tracks in the offline mix', async () => {
    fixture.entries = [row('wrong', 'Other Group'), row('right', 'Example Ensemble')];
    const mix = await buildArtistMix(seed());
    expect(mix.map((item) => item.sourceId)).toEqual(['seed', 'right']);
  });
  it('does not match an empty normalised requested artist', () => {
    fixture.entries = [row('right', 'Example Ensemble'), row('wrong', 'Other Group')];
    expect(continuation(new Set(), '...')).toEqual([]);
  });
});
