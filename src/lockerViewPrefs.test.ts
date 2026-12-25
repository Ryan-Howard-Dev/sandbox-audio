/**
 * @vitest-environment node
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadLockerViewPrefs, saveLockerViewPrefs } from './lockerViewPrefs';
import { saveSecuritySettings } from './securitySettings';
import { firstRunGetItem, firstRunSetItem } from './firstRunStorage';

vi.mock('./tier34/client', () => ({ OAUTH_TOKEN_KEY: 'fixture-oauth' }));
vi.mock('./scrobbleSettings', () => ({
  LASTFM_API_KEY: 'fixture-api',
  LASTFM_SESSION_KEY: 'fixture-session',
  LISTENBRAINZ_TOKEN_KEY: 'fixture-token',
}));

const KEY = 'sandbox_locker_view_prefs_v1';
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

describe('locker view preferences follow Data Persistence', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    Object.defineProperty(globalThis, 'window', {
      configurable: true, writable: true, value: { dispatchEvent: () => true },
    });
  });
  afterEach(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });

  it('makes an existing locker view session-only when persistence is disabled', () => {
    const specific = saveLockerViewPrefs({ sortBy: 'artist', viewMode: 'tracks', layoutMode: 'list', browseFilter: 'synced' });
    firstRunSetItem('sandbox_onboarding_complete', 'true');
    saveSecuritySettings({ dataPersistence: false });

    expect(localStorage.getItem(KEY)).toBeNull();
    expect(sessionStorage.getItem(KEY)).not.toBeNull();
    expect(loadLockerViewPrefs()).toEqual(specific);

    sessionStorage.clear();
    expect(loadLockerViewPrefs()).toEqual({
      sortBy: 'title', viewMode: 'albums', layoutMode: 'grid', browseFilter: 'all',
    });
    expect(firstRunGetItem('sandbox_onboarding_complete')).toBe('true');
  });

  it('preserves the current locker view after enabling persistence', () => {
    saveSecuritySettings({ dataPersistence: false });
    const specific = saveLockerViewPrefs({ sortBy: 'added', layoutMode: 'list', browseFilter: 'downloaded' });
    saveSecuritySettings({ dataPersistence: true });

    expect(localStorage.getItem(KEY)).not.toBeNull();
    expect(sessionStorage.getItem(KEY)).toBeNull();
    sessionStorage.clear();
    expect(loadLockerViewPrefs()).toEqual(specific);
  });

  it('retains the latest session choice through a disable-enable cycle', () => {
    saveLockerViewPrefs({ sortBy: 'artist' });
    saveSecuritySettings({ dataPersistence: false });
    saveLockerViewPrefs({ sortBy: 'added' });
    saveSecuritySettings({ dataPersistence: true });
    sessionStorage.clear();
    expect(loadLockerViewPrefs().sortBy).toBe('added');
  });

  it('retains ordinary durable defaults without a persistence toggle', () => {
    saveLockerViewPrefs({ browseFilter: 'artists' });
    sessionStorage.clear();
    expect(loadLockerViewPrefs().browseFilter).toBe('artists');
  });

  it('retains ordinary session-only defaults while persistence stays disabled', () => {
    saveSecuritySettings({ dataPersistence: false });
    saveLockerViewPrefs({ layoutMode: 'list' });
    sessionStorage.clear();
    expect(loadLockerViewPrefs().layoutMode).toBe('grid');
  });
});
