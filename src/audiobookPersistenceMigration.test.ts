/** @vitest-environment node */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./tier34/client', () => ({
  OAUTH_TOKEN_KEY: 'sandbox_oauth_token',
}));

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
const key = 'sandbox_audiobook_progress_v1';
const bookKey = 'audiobook:fictional-1';
const entry = {
  bookKey,
  chapterIndex: 1,
  offsetSeconds: 17,
  durationSeconds: 120,
  chapterCount: 4,
  updatedAt: 1_000,
  title: 'Fictional book',
  author: 'Fictional author',
};

describe('audiobook resume metadata follows Defense Data Persistence', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubGlobal('window', new EventTarget());
  });

  afterAll(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });

  it('stores new session-only progress in sessionStorage and loses it on tab closure', async () => {
    const { saveSecuritySettings } = await import('./securitySettings');
    const store = await import('./audiobookProgress');
    saveSecuritySettings({ dataPersistence: false });
    store.saveAudiobookProgress(entry);
    expect(store.getAudiobookProgress(bookKey)).toMatchObject(entry);
    expect(localStorage.getItem(key)).toBeNull();
    expect(sessionStorage.getItem(key)).not.toBeNull();
    sessionStorage.clear();
    vi.resetModules();
    expect((await import('./audiobookProgress')).getAudiobookProgress(bookKey)).toBeNull();
  });

  it('preserves the current book when switching from session to persistent mode', async () => {
    const { saveSecuritySettings } = await import('./securitySettings');
    const store = await import('./audiobookProgress');
    saveSecuritySettings({ dataPersistence: false });
    store.saveAudiobookProgress(entry);
    expect(sessionStorage.getItem(key)).not.toBeNull();
    saveSecuritySettings({ dataPersistence: true });
    expect(sessionStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem(key)).not.toBeNull();
    sessionStorage.clear();
    vi.resetModules();
    expect((await import('./audiobookProgress')).getAudiobookProgress(bookKey)).toMatchObject(entry);
  });

  it('moves persistent progress into the active session on disabling persistence', async () => {
    const { saveSecuritySettings } = await import('./securitySettings');
    const store = await import('./audiobookProgress');
    saveSecuritySettings({ dataPersistence: true });
    store.saveAudiobookProgress(entry);
    expect(localStorage.getItem(key)).not.toBeNull();
    saveSecuritySettings({ dataPersistence: false });
    expect(store.getAudiobookProgress(bookKey)).toMatchObject(entry);
    expect(localStorage.getItem(key)).toBeNull();
    expect(sessionStorage.getItem(key)).not.toBeNull();
    sessionStorage.clear();
    vi.resetModules();
    expect((await import('./audiobookProgress')).getAudiobookProgress(bookKey)).toBeNull();
  });

  it('uses identical persistence flag defaults and values in preferences and Defense', async () => {
    const prefs = await import('./prefsStorage');
    const security = await import('./securitySettings');
    const store = await import('./audiobookProgress');
    expect(prefs.DATA_PERSISTENCE_KEY).toBe(security.DATA_PERSISTENCE_KEY);
    for (const [value, persistent] of [[null, true], ['true', true], ['false', false], ['unexpected', false]] as const) {
      localStorage.clear();
      sessionStorage.clear();
      if (value !== null) localStorage.setItem(security.DATA_PERSISTENCE_KEY, value);
      expect(prefs.loadDataPersistence()).toBe(persistent);
      expect(security.loadSecuritySettings().dataPersistence).toBe(persistent);
      store.saveAudiobookProgress(entry);
      expect((persistent ? localStorage : sessionStorage).getItem(key)).not.toBeNull();
      expect((persistent ? sessionStorage : localStorage).getItem(key)).toBeNull();
    }
  });

  it('keeps the default persistent behaviour and clears the selected book', async () => {
    const store = await import('./audiobookProgress');
    store.saveAudiobookProgress(entry);
    expect(localStorage.getItem(key)).not.toBeNull();
    sessionStorage.clear();
    vi.resetModules();
    const reopened = await import('./audiobookProgress');
    expect(reopened.getAudiobookProgress(bookKey)).toMatchObject(entry);
    reopened.clearAudiobookProgress(bookKey);
    expect(reopened.getAudiobookProgress(bookKey)).toBeNull();
  });
});
