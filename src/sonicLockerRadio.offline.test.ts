/**
 * @vitest-environment node
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaEnvelope } from './sandboxLayer1';
import * as lockerStorage from './lockerStorage';
import type { LockerEntry } from './lockerStorage';
import * as sessionTaste from './sessionTaste';
import * as tasteProfile from './tasteProfile';
import * as tasteScoring from './tasteScoring';
import * as sonicAnalysis from './sonicAnalysisQueue';
import * as tasteManifest from './tasteManifest';
import { lockerEntryToEnvelope } from './smartPlaylistEngine';
import { buildSonicLockerQueue, buildSonicLockerContinuation } from './sonicLockerRadio';

function row(id: string, url: string, offlineReady?: boolean): LockerEntry {
  return { id, title: id, artist: 'Synthetic', genre: 'Synthetic', albumName: 'Fixture',
    durationSeconds: 100, addedAt: 1, url, offlineReady };
}

const a = row('locker-a', '', true);
const b = row('locker-b', 'content://synthetic/locker/b', true);
const c = row('locker-c', 'https://synthetic.invalid/stale', false);
const e = row('locker-e', 'blob:synthetic-stale');
const rows = [a, b, c, row('locker-d', '', false), e];

const ids = (picks: ReturnType<typeof buildSonicLockerQueue>) =>
  picks.map((pick) => pick.envelope.envelopeId);

describe('Sonic Locker offline admission', () => {
  beforeEach(() => {
    vi.spyOn(lockerStorage, 'getLockerEntriesSnapshot').mockReturnValue(rows);
    vi.spyOn(lockerStorage, 'resolveLockerEntryGroupArt').mockReturnValue(undefined);
    vi.spyOn(sessionTaste, 'getSessionVector').mockReturnValue(null);
    vi.spyOn(tasteProfile, 'getTasteProfile').mockReturnValue({
      schemaVersion: 1, trackAffinity: {}, artistAffinity: {}, albumAffinity: {},
      genreAffinity: {}, explicitFeedback: {}, updatedAt: 1,
    });
    vi.spyOn(tasteManifest, 'getActiveSonicRecipe').mockReturnValue(null);
    vi.spyOn(tasteScoring, 'explainCandidateScore').mockImplementation((env) => ({
      total: env.envelopeId === 'local-locker-b' ? 20 : 10,
      disqualified: false, factors: [],
    }));
    vi.spyOn(sonicAnalysis, 'ensureSonicAnalysisForEnvelope').mockImplementation(() => {});
    vi.spyOn(Math, 'random').mockReturnValue(0);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('includes verified audio even with a blank URL, and excludes unready and unknown rows', () => {
    const picks = buildSonicLockerQueue(10);
    expect(ids(picks)).toEqual(['local-locker-b', 'local-locker-a']);
    expect(picks[1].envelope).toEqual(lockerEntryToEnvelope(a));
    expect(picks[1].envelope.url).toBe('');
  });

  it('rejects explicitly unready and unknown local seeds before requesting analysis', () => {
    for (const bad of [c, e]) {
      expect(ids(buildSonicLockerQueue(1, lockerEntryToEnvelope(bad)))).toEqual(['local-locker-b']);
    }
    expect(sonicAnalysis.ensureSonicAnalysisForEnvelope).not.toHaveBeenCalled();
  });

  it('pins the canonical playable row for a blank or stale same-identity seed', () => {
    const canonical = lockerEntryToEnvelope(a);
    const stale = { ...canonical, title: 'Stale title', url: 'https://synthetic.invalid/stale-a' };
    expect(buildSonicLockerQueue(1, canonical)[0].envelope).toEqual(canonical);
    expect(buildSonicLockerQueue(1, stale)[0].envelope).toEqual(canonical);
    expect(ids(buildSonicLockerQueue(1, { ...stale, sourceId: 'locker-other' }))).toEqual(['local-locker-b']);
  });

  it('preserves a legitimate nonlocker explicit URL seed', () => {
    const seed: MediaEnvelope = {
      envelopeId: 'external', sourceId: 'external', title: 'Synthetic external', artist: 'Synthetic',
      url: 'https://synthetic.invalid/fixture', durationSeconds: 100, provider: 'https',
      transport: 'element-src',
    };
    expect(buildSonicLockerQueue(1, seed)[0].envelope).toEqual(seed);
  });

  it('uses the ready blank-URL recipe result and keeps continuation exclusions', () => {
    vi.spyOn(tasteManifest, 'resolveSeedEnvelopeFromRecipe').mockImplementation(
      (_recipe, pool) => pool.find((env) => env.envelopeId === 'local-locker-a'),
    );
    expect(ids(buildSonicLockerQueue(1))).toEqual(['local-locker-a']);
    expect(ids(buildSonicLockerContinuation(new Set(['local-locker-b']), 10))).toEqual(['local-locker-a']);
  });
});
