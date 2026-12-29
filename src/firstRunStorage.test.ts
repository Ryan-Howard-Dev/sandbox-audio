import { beforeEach, describe, expect, it, vi } from 'vitest';
import { firstRunGetItem, firstRunSetItem } from './firstRunStorage';
import { migratePrefsOnPersistenceChange } from './prefsStorage';

describe('firstRunStorage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('persists in localStorage regardless of session storage', () => {
    firstRunSetItem('sandbox_onboarding_complete', 'true');
    expect(localStorage.getItem('sandbox_onboarding_complete')).toBe('true');
    expect(sessionStorage.getItem('sandbox_onboarding_complete')).toBeNull();
    expect(firstRunGetItem('sandbox_onboarding_complete')).toBe('true');
  });

  it('migrates legacy session-only values to localStorage', () => {
    sessionStorage.setItem('sandbox_onboarding_complete', 'true');
    expect(firstRunGetItem('sandbox_onboarding_complete')).toBe('true');
    expect(localStorage.getItem('sandbox_onboarding_complete')).toBe('true');
    expect(sessionStorage.getItem('sandbox_onboarding_complete')).toBeNull();
  });
  it('retains only first-run completion flags through disabling persistence and reopening', () => {
    firstRunSetItem('sandbox_onboarding_complete', 'true');
    firstRunSetItem('sandbox_server_setup_complete_v1', 'false');
    localStorage.setItem('sandbox_onboarding_taste_seeds_v1', '{"genres":["Fictional"]}');
    migratePrefsOnPersistenceChange(false);

    expect(localStorage.getItem('sandbox_onboarding_taste_seeds_v1')).toBeNull();
    expect(sessionStorage.getItem('sandbox_onboarding_taste_seeds_v1')).toBe('{"genres":["Fictional"]}');
    sessionStorage.clear();

    expect(firstRunGetItem('sandbox_onboarding_complete')).toBe('true');
    expect(firstRunGetItem('sandbox_server_setup_complete_v1')).toBe('false');
  });

  it('recovers legacy session-only flags without replacing an existing durable flag', () => {
    sessionStorage.setItem('sandbox_onboarding_complete', 'true');
    localStorage.setItem('sandbox_server_setup_complete_v1', 'false');
    sessionStorage.setItem('sandbox_server_setup_complete_v1', 'true');

    migratePrefsOnPersistenceChange(false);
    expect(localStorage.getItem('sandbox_onboarding_complete')).toBe('true');
    expect(localStorage.getItem('sandbox_server_setup_complete_v1')).toBe('false');
    expect(sessionStorage.getItem('sandbox_onboarding_complete')).toBeNull();
    expect(sessionStorage.getItem('sandbox_server_setup_complete_v1')).toBeNull();
    migratePrefsOnPersistenceChange(true);
    expect(firstRunGetItem('sandbox_onboarding_complete')).toBe('true');
    expect(firstRunGetItem('sandbox_server_setup_complete_v1')).toBe('false');
  });
});

// A Storage implementation can silently decline a write without throwing.
// Retain the recoverable session flag until durable readback succeeds.
describe('first-run durable readback', () => {
  const key = 'sandbox_onboarding_complete';
  function withSilentLocalWrite(run: (storage: Storage, recover: () => void) => void) {
    const values = new Map<string, string>();
    let blocked = true;
    const storage: Storage = {
      get length() { return values.size; },
      key(index) { return [...values.keys()][index] ?? null; },
      getItem(name) { return values.get(name) ?? null; },
      setItem(name, value) { if (!blocked) values.set(name, value); },
      removeItem(name) { values.delete(name); },
      clear() { values.clear(); },
    };
    sessionStorage.clear();
    sessionStorage.setItem(key, 'true');
    vi.stubGlobal('localStorage', storage);
    try { run(storage, () => { blocked = false; }); }
    finally { vi.unstubAllGlobals(); sessionStorage.clear(); }
  }
  it('retains a session flag when a durable migration silently fails, then retries', () => {
    withSilentLocalWrite((storage, recover) => {
      expect(firstRunGetItem(key)).toBe('true');
      expect(storage.getItem(key)).toBeNull();
      expect(sessionStorage.getItem(key)).toBe('true');
      recover();
      expect(firstRunGetItem(key)).toBe('true');
      expect(storage.getItem(key)).toBe('true');
      expect(sessionStorage.getItem(key)).toBeNull();
    });
  });

  it('does not discard a session flag during a failed persistence-toggle migration', () => {
    withSilentLocalWrite((storage, recover) => {
      migratePrefsOnPersistenceChange(false);
      expect(storage.getItem(key)).toBeNull();
      expect(sessionStorage.getItem(key)).toBe('true');
      recover();
      migratePrefsOnPersistenceChange(false);
      expect(storage.getItem(key)).toBe('true');
      expect(sessionStorage.getItem(key)).toBeNull();
    });
  });
});

// The degraded session route may discard an older durable value only after
// establishing that its replacement really exists in sessionStorage.
describe('first-run session replacement readback', () => {
  function memory(values: Record<string, string>, blocked = false, readDenied = false): Storage {
    const rows = new Map(Object.entries(values));
    return {
      get length() { return rows.size; },
      key(index) { return [...rows.keys()][index] ?? null; },
      getItem(name) { if (readDenied) throw new DOMException('Read denied', 'SecurityError'); return rows.get(name) ?? null; },
      setItem(name, value) { if (!blocked) rows.set(name, value); },
      removeItem(name) { rows.delete(name); },
      clear() { rows.clear(); },
    };
  }
  for (const key of ['sandbox_onboarding_complete', 'sandbox_server_setup_complete_v1']) {
    it(`preserves durable ${key} on silent dual-store write failure`, () => {
      const local = memory({ sandbox_data_persistence: 'false', [key]: 'true' }, true);
      const session = memory({}, true);
      vi.stubGlobal('localStorage', local); vi.stubGlobal('sessionStorage', session);
      try {
        firstRunSetItem(key, 'false');
        expect(local.getItem(key)).toBe('true');
        expect(session.getItem(key)).toBeNull();
      } finally { vi.unstubAllGlobals(); }
    });
    it(`preserves durable ${key} when the session readback throws`, () => {
      const local = memory({ sandbox_data_persistence: 'false', [key]: 'true' }, true);
      const session = memory({}, false, true);
      vi.stubGlobal('localStorage', local); vi.stubGlobal('sessionStorage', session);
      try {
        firstRunSetItem(key, 'false');
        expect(local.getItem(key)).toBe('true');
      } finally { vi.unstubAllGlobals(); }
    });
    it(`permits verified degraded session replacement for ${key}`, () => {
      const local = memory({ sandbox_data_persistence: 'false', [key]: 'true' }, true);
      const session = memory({});
      vi.stubGlobal('localStorage', local); vi.stubGlobal('sessionStorage', session);
      try {
        firstRunSetItem(key, 'false');
        expect(local.getItem(key)).toBeNull();
        expect(session.getItem(key)).toBe('false');
        expect(firstRunGetItem(key)).toBe('false');
      } finally { vi.unstubAllGlobals(); }
    });
  }
});
