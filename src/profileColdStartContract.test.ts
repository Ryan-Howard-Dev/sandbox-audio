import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { describe, it } from 'vitest';
import type { SandboxProfile, UseProfileResult } from './sandboxLayer1';

// Execute the exact profile initializer without loading audio providers, UI or native IPC.
const source = readFileSync(new URL('./sandboxLayer1.ts', import.meta.url), 'utf8');
const start = source.indexOf('const PROFILES_STORAGE_KEY');
const end = source.indexOf('function isCandidateValid(', start);
assert.ok(start >= 0 && end > start);
const profileSource = stripTypeScriptTypes(
  source.slice(start, end).replace(/\bexport (?=(?:interface|function)\b)/g, ''),
  { mode: 'transform' },
);
const initialize = new Function(
  'localStorage', 'useState', 'useCallback',
  profileSource + '\nreturn useProfile();',
) as (storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  useState: (initial: unknown) => [unknown, () => void],
  useCallback: (callback: unknown) => unknown) => UseProfileResult;

const profilesKey = 'sandbox_music_profiles_v1';
const activeKey = 'sandbox_music_active_profile_id_v1';
const saved: SandboxProfile = { id: 'profile-test', displayName: 'Fixture', createdAt: 1, lastActiveAt: 2 };

function coldStart(values: Record<string, string>, denied: string[] = []): UseProfileResult {
  return initialize({
    getItem(key) {
      if (denied.includes(key)) throw new DOMException('Storage unavailable', 'SecurityError');
      return values[key] ?? null;
    },
    setItem() { assert.fail('Cold start must not write profile storage'); },
    removeItem() { assert.fail('Cold start must not remove profile storage'); },
  }, (initial) => [typeof initial === 'function' ? initial() : initial, () => {}], (callback) => callback);
}

describe('desktop profile cold-start storage contract', () => {
  it('retains valid saved profiles and falls back to login when the active-id read throws', () => {
    const result = coldStart({ [profilesKey]: JSON.stringify([saved]), [activeKey]: saved.id }, [activeKey]);
    assert.deepEqual(result.profiles, [saved]);
    assert.equal(result.activeProfile, null);
    assert.equal(result.requiresSystemLogin, true);
  });
  it('does not crash when both profile storage reads are denied', () => {
    const result = coldStart({}, [profilesKey, activeKey]);
    assert.deepEqual(result.profiles, []);
    assert.equal(result.activeProfile, null);
    assert.equal(result.requiresSystemLogin, true);
  });
  it('restores the saved identity on an ordinary restart without writes', () => {
    const result = coldStart({ [profilesKey]: JSON.stringify([saved]), [activeKey]: saved.id });
    assert.deepEqual(result.activeProfile, saved);
    assert.equal(result.requiresSystemLogin, false);
  });
  it('does not invent an identity for a missing or stale selected id', () => {
    for (const values of [{ [profilesKey]: JSON.stringify([saved]) }, { [profilesKey]: JSON.stringify([saved]), [activeKey]: 'unknown' }]) {
      const result = coldStart(values);
      assert.deepEqual(result.profiles, [saved]);
      assert.equal(result.activeProfile, null);
      assert.equal(result.requiresSystemLogin, true);
    }
  });
  it('keeps a valid profile when malformed peers are present', () => {
    const result = coldStart({ [profilesKey]: JSON.stringify([null, {}, { id: 5, displayName: 'Bad' }, saved]), [activeKey]: saved.id });
    assert.deepEqual(result.profiles, [saved]);
    assert.deepEqual(result.activeProfile, saved);
  });
  it('falls back to login when only the profile rows are unreadable', () => {
    const result = coldStart({ [activeKey]: saved.id }, [profilesKey]);
    assert.deepEqual(result.profiles, []);
    assert.equal(result.activeProfile, null);
    assert.equal(result.requiresSystemLogin, true);
  });
});
