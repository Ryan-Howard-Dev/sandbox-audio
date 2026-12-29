import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { describe, it } from 'vitest';

// Execute the actual source closures without React, native IPC or audio providers.
const profileFile = readFileSync(new URL('./sandboxLayer1.ts', import.meta.url), 'utf8');
const profileStart = profileFile.indexOf('const PROFILES_STORAGE_KEY');
const profileEnd = profileFile.indexOf('function isCandidateValid(', profileStart);
assert.ok(profileStart >= 0 && profileEnd > profileStart);
const profileCode = stripTypeScriptTypes(profileFile.slice(profileStart, profileEnd).replace(/\bexport (?=(?:interface|function)\b)/g, ''), { mode: 'transform' });
const initialize = new Function('localStorage', 'useState', 'useCallback', profileCode + '\nreturn useProfile();');
const profilesKey = 'sandbox_music_profiles_v1';
const activeKey = 'sandbox_music_active_profile_id_v1';
const saved = { id: 'profile-old', displayName: 'Existing', createdAt: 1, lastActiveAt: 2 };
function memoryStorage(values: Record<string, string> = {}, denied: string[] = [], deniedReads: string[] = [], noOpWrites: string[] = []) {
  const data = new Map(Object.entries(values));
  return { data, getItem(k: string) { if (deniedReads.includes(k)) throw new DOMException('Read denied', 'SecurityError'); return data.get(k) ?? null; },
    setItem(k: string, v: string) { if (denied.includes(k)) throw new DOMException('Storage unavailable', 'QuotaExceededError'); if (!noOpWrites.includes(k)) data.set(k, v); },
    removeItem(k: string) { data.delete(k); } };
}
function mount(storage: ReturnType<typeof memoryStorage>) {
  const state: unknown[] = [];
  const profile = initialize(storage, (initial: unknown) => {
    const i = state.length; state.push(typeof initial === 'function' ? initial() : initial);
    return [state[i], (next: unknown) => { state[i] = typeof next === 'function' ? next(state[i]) : next; }];
  }, (fn: unknown) => fn);
  return { profile, state };
}
const wizard = readFileSync(new URL('./components/OnboardingWizard.tsx', import.meta.url), 'utf8');
const wizardStart = wizard.indexOf('const persistChoices = useCallback(');
const wizardEnd = wizard.indexOf('const browseLockerFolder', wizardStart);
assert.ok(wizardStart >= 0 && wizardEnd > wizardStart);
const wizardCode = stripTypeScriptTypes(wizard.slice(wizardStart, wizardEnd), { mode: 'transform' });
function finish(profileFails: boolean, flagFails: boolean, blocked?: 'seeds' | 'aggregate' | 'locker' | 'autostart' | 'cast') {
  let flag = false, error = false, completes = 0, flagWrites = 0, profiles = 0, tastes = 0;
  const factory = new Function('useCallback', 'buildTasteSeeds', 'saveOnboardingTasteSeeds', 'applyOnboardingTasteSeeds', 'loadSandboxServerMode', 'saveSandboxServerAutoStart', 'lockerRootPath', 'persistLockerRootPath', 'displayName', 'defaultDisplayName', 'enterAs', 'saveOnboardingComplete', 'loadOnboardingComplete', 'onComplete', 'setFinishError', 'stepIds', 'castChoiceEdited', 'castBrowser', 'saveCastBrowserChoice', wizardCode + '\nreturn persistChoices;');
  const callback = factory((f: unknown) => f, () => ({ genres: ['fixture'] }), () => { tastes++; return blocked !== 'seeds'; }, () => blocked !== 'aggregate', () => blocked === 'autostart' ? 'anchor' : 'remote', () => blocked !== 'autostart', blocked === 'locker' ? 'Q:/fixture-only' : '', () => blocked !== 'locker', 'Fixture', () => 'Operator', () => { profiles++; if (profileFails) throw new DOMException('Storage unavailable', 'QuotaExceededError'); return { id: 'profile-fixture' }; }, () => { flagWrites++; if (!flagFails) flag = true; }, () => flag, () => { completes++; }, (v: boolean) => { error = v; }, ['taste'], blocked === 'cast', 'chrome', () => blocked !== 'cast');
  callback();
  return { flag, error, completes, flagWrites, profiles, tastes };
}

describe('profile onboarding durable-write ordering source contract', () => {
  it('does not publish a new in-memory profile when writing its record fails', () => {
    const storage = memoryStorage({}, [profilesKey]); const shown = mount(storage);
    assert.throws(() => shown.profile.enterAs('Fixture'));
    assert.deepEqual(shown.state[0], []); assert.equal(shown.state[1], null);
    assert.equal(storage.data.has(profilesKey), false);
  });
  it('keeps the active profile unchanged when its selection write fails', () => {
    const storage = memoryStorage({ [profilesKey]: JSON.stringify([saved]), [activeKey]: saved.id }, [activeKey]); const shown = mount(storage);
    assert.throws(() => shown.profile.enterAs('New Fixture'));
    assert.deepEqual(shown.state[1], saved); assert.equal(storage.data.get(activeKey), saved.id);
    assert.equal(JSON.parse(storage.data.get(profilesKey)!).length, 2);
    assert.deepEqual(mount(storage).profile.activeProfile, saved);
  });
  it('preserves the previous active selection when activating an existing profile fails', () => {
    const other = { ...saved, id: 'profile-other', displayName: 'Other' };
    const storage = memoryStorage({ [profilesKey]: JSON.stringify([saved, other]), [activeKey]: saved.id }, [activeKey]); const shown = mount(storage);
    assert.throws(() => shown.profile.selectProfile(other.id));
    assert.deepEqual(shown.state[1], saved); assert.deepEqual(mount(storage).profile.activeProfile, saved);
  });
  it('does not overwrite unreadable existing profile rows when writes still work', () => {
    const original = JSON.stringify([saved]); const deniedReads = [profilesKey];
    const storage = memoryStorage({ [profilesKey]: original, [activeKey]: saved.id }, [], deniedReads);
    const shown = mount(storage); assert.deepEqual(shown.state[0], []);
    assert.throws(() => shown.profile.enterAs('New Fixture'));
    assert.equal(storage.data.get(profilesKey), original); assert.equal(storage.data.get(activeKey), saved.id);
    deniedReads.length = 0; assert.deepEqual(mount(storage).profile.activeProfile, saved);
  });
  it('does not mutate profile rows when the previous active-id read is denied', () => {
    const original = JSON.stringify([saved]); const storage = memoryStorage({ [profilesKey]: original, [activeKey]: saved.id }, [], [activeKey]);
    assert.throws(() => mount(storage).profile.enterAs('New Fixture'));
    assert.equal(storage.data.get(profilesKey), original); assert.equal(storage.data.get(activeKey), saved.id);
  });
  it('rejects a silent profile-list write and retains the previous stored identity', () => {
    const original = JSON.stringify([saved]);const storage = memoryStorage({ [profilesKey]: original, [activeKey]: saved.id }, [], [], [profilesKey]); const shown = mount(storage);
    assert.throws(() => shown.profile.enterAs('New Fixture')); assert.deepEqual(shown.state[0], [saved]); assert.deepEqual(shown.state[1], saved);
    assert.equal(storage.data.get(profilesKey), original); assert.equal(storage.data.get(activeKey), saved.id);
  });
  it('rejects a silent active selection write and permits an exact retry without duplicates', () => {
    const noOp = [activeKey]; const storage = memoryStorage({ [profilesKey]: JSON.stringify([saved]), [activeKey]: saved.id }, [], [], noOp); const shown = mount(storage);
    assert.throws(() => shown.profile.enterAs('New Fixture')); assert.deepEqual(shown.state[1], saved); assert.equal(storage.data.get(activeKey), saved.id);
    const rows = JSON.parse(storage.data.get(profilesKey)!); assert.equal(rows.length, 2);
    noOp.length = 0; const retried = mount(storage).profile.enterAs('New Fixture'); assert.equal(retried.id, rows[1].id); assert.equal(JSON.parse(storage.data.get(profilesKey)!).length, 2); assert.equal(mount(storage).profile.activeProfile.id, retried.id);
  });
  it('reads current durable profile rows rather than overwriting a peer added after mount', () => {
    const storage = memoryStorage({ [profilesKey]: JSON.stringify([saved]), [activeKey]: saved.id }); const shown = mount(storage);
    const peer = { ...saved, id: 'profile-peer', displayName: 'Peer' }; storage.data.set(profilesKey, JSON.stringify([saved, peer]));
    shown.profile.enterAs('New Fixture'); assert.deepEqual(JSON.parse(storage.data.get(profilesKey)!).slice(0, 2), [saved, peer]);
  });
  it('restores a successful profile after a fresh initializer', () => {
    const storage = memoryStorage(); const first = mount(storage); const created = first.profile.enterAs('Fixture');
    assert.equal(storage.data.get(activeKey), created.id); assert.deepEqual(mount(storage).profile.activeProfile, created);
  });
  it('reuses the saved profile without duplication after a failed selection write and retry', () => {
    const denied = [activeKey]; const storage = memoryStorage({}, denied);
    assert.throws(() => mount(storage).profile.enterAs('Fixture'));
    const persisted = JSON.parse(storage.data.get(profilesKey)!);
    assert.equal(persisted.length, 1); assert.equal(storage.data.has(activeKey), false);
    denied.length = 0;
    const retried = mount(storage).profile.enterAs('Fixture');
    assert.equal(retried.id, persisted[0].id);
    assert.equal(JSON.parse(storage.data.get(profilesKey)!).length, 1);
    assert.equal(mount(storage).profile.activeProfile.id, retried.id);
  });
  it('does not mark setup complete if entering the profile throws', () => {
    const state = finish(true, false);
    assert.deepEqual(state, { flag: false, error: true, completes: 0, flagWrites: 0, profiles: 1, tastes: 0 });
  });
  it('does not leave setup when the completion flag cannot be read back', () => {
    const state = finish(false, true);
    assert.deepEqual(state, { flag: false, error: true, completes: 0, flagWrites: 1, profiles: 1, tastes: 1 });
  });
  it('completes once after successful profile and first-run flag readback', () => {
    assert.deepEqual(finish(false, false), { flag: true, error: false, completes: 1, flagWrites: 1, profiles: 1, tastes: 1 });
  });
  it('withholds completion for every rejected selected preference write', () => {
    for (const blocked of ['seeds', 'aggregate', 'locker', 'autostart', 'cast'] as const) {
      const state = finish(false, false, blocked);
      assert.equal(state.completes, 0, blocked);
      assert.equal(state.flagWrites, 0, blocked);
      assert.equal(state.error, true, blocked);
    }
  });
  it('shows the localized setup failure alert when the write is blocked', () => {
    const locale = JSON.parse(readFileSync(new URL('./i18n/locales/en.json', import.meta.url), 'utf8'));
    assert.match(wizard, /finishError && <p role="alert"[^>]*>\{t\('onboarding\.finish\.saveFailed'\)\}/);
    assert.match(locale.onboarding.finish.saveFailed, /save your profile or setup/);
  });
});
