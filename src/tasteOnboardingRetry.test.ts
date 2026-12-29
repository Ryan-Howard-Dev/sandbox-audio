import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { describe, it } from 'vitest';

// Exercise exact taste profile source functions without loading native providers.
const source = readFileSync(new URL('./tasteProfile.ts', import.meta.url), 'utf8');
function getFn(name: string): string {
  const match = source.match(new RegExp('^(?:export )?function ' + name + '\\([\\s\\S]*?^}\\s*$', 'm'));
  assert.ok(match, name);
  return match[0];
}
function getConst(name: string): string {
  const match = source.match(new RegExp('^(?:export )?const ' + name + ' = [^;]+;', 'm'));
  assert.ok(match, name);
  return match[0];
}
const code = stripTypeScriptTypes([
  ...['TASTE_PROFILE_KEY', 'ONBOARDING_GENRE_BOOST', 'ONBOARDING_ARTIST_BOOST', 'FOLLOWED_ARTIST_BOOST', 'PLAYLIST_TRACK_BOOST'].map(getConst),
  'let cachedProfile: TasteProfileV1 | null = null;',
  ...['emptyProfile', 'artistAffinityKey', 'readOnboardingSeedApplications', 'readProfile', 'readProfileForMutation', 'writeProfile', 'addToMap', 'applySeedContribution', 'applyOnboardingTasteSeeds', 'rebuildTasteProfile'].map(getFn),
].join('\n').replace(/\bexport (?=(?:interface|function|const|type)\b)/g, ''), { mode: 'transform' });
const instantiate = new Function('prefsGetItem', 'prefsReadItemChecked', 'prefsSetItem', 'normalizeIdentityKey', 'getAllPlayEvents', 'getFollowedArtists', 'collectManualPlaylistEnvelopeIds', 'applyExplicitFeedback', code + '\nreturn {readProfile, applyOnboardingTasteSeeds, rebuildTasteProfile, cached:()=>cachedProfile};');
function memory() {
  let value: string | null = null;
  let denied = false, deniedRead = false;
  const mount = () => instantiate(() => value, () => deniedRead ? { ok: false, value: null } : { ok: true, value }, (_: string, v: string) => { if (denied) return false; value = v; return true; }, (s: string) => s.trim().toLowerCase(), () => [], () => [], () => new Set(), () => {});
  return { mount, deny: (next: boolean) => { denied = next; }, denyRead: (next: boolean) => { deniedRead = next; }, raw: () => value };
}
const seeds = { genres: ['Fixture'], artistsFreeText: 'Fixture Artist' };

describe('onboarding taste aggregate marker source contract', () => {
  it('applies once per profile across retry, fresh module and full rebuild', () => {
    const storage = memory(); const first = storage.mount();
    assert.equal(first.applyOnboardingTasteSeeds(seeds, 'profile-1'), true);
    assert.equal(first.applyOnboardingTasteSeeds(seeds, 'profile-1'), true);
    const fresh = storage.mount(); assert.equal(fresh.applyOnboardingTasteSeeds(seeds, 'profile-1'), true);
    const rebuilt = fresh.rebuildTasteProfile();
    assert.equal(rebuilt.genreAffinity.fixture, 4); assert.equal(rebuilt.artistAffinity['fixture artist'], 3);
    assert.equal(rebuilt.onboardingSeedApplications.length, 1);
    assert.equal(storage.mount().readProfile().genreAffinity.fixture, 4);
  });
  it('atomically withholds a denied write and preserves the existing cache and ledger', () => {
    const storage = memory(); const taste = storage.mount(); assert.equal(taste.applyOnboardingTasteSeeds(seeds, 'profile-1'), true);
    const before = storage.raw(); const cached = taste.cached(); storage.deny(true);
    assert.equal(taste.applyOnboardingTasteSeeds({ genres: ['New'] }, 'profile-1'), false);
    assert.equal(storage.raw(), before); assert.equal(taste.cached(), cached);
    storage.deny(false); assert.equal(taste.applyOnboardingTasteSeeds({ genres: ['New'] }, 'profile-1'), true);
    assert.equal(taste.readProfile().genreAffinity.fixture, 0); assert.equal(taste.readProfile().genreAffinity.new, 4);
  });
  it('does not overwrite an unreadable existing aggregate', () => {
    const storage = memory(); const taste = storage.mount(); assert.equal(taste.applyOnboardingTasteSeeds(seeds, 'profile-1'), true);
    const before = storage.raw(); storage.denyRead(true);
    assert.equal(taste.applyOnboardingTasteSeeds({ genres: ['New'] }, 'profile-1'), false);
    assert.equal(storage.raw(), before); storage.denyRead(false);
    assert.equal(taste.readProfile().genreAffinity.fixture, 4);
  });
  it('does not erase a retry ledger when a scheduled rebuild cannot read the stored profile', () => {
    const storage = memory();const taste = storage.mount(); assert.equal(taste.applyOnboardingTasteSeeds(seeds, 'profile-1'), true);
    const before = storage.raw(); storage.denyRead(true); taste.rebuildTasteProfile();
    assert.equal(storage.raw(), before); storage.denyRead(false);
    assert.equal(storage.mount().applyOnboardingTasteSeeds(seeds, 'profile-1'), true);
    assert.equal(storage.mount().readProfile().genreAffinity.fixture, 4);
  });
  it('retains contributions to the global aggregate from a different profile', () => {
    const storage = memory(); const taste = storage.mount(); assert.equal(taste.applyOnboardingTasteSeeds(seeds, 'profile-1'), true);
    assert.equal(taste.applyOnboardingTasteSeeds(seeds, 'profile-2'), true);
    assert.equal(taste.readProfile().genreAffinity.fixture, 8);
    assert.equal(taste.applyOnboardingTasteSeeds({ genres: [] }, 'profile-1'), true);
    assert.equal(taste.readProfile().genreAffinity.fixture, 4);
    assert.equal(taste.rebuildTasteProfile().genreAffinity.fixture, 4);
  });
});
