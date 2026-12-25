import { beforeEach, describe, expect, it } from 'vitest';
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
