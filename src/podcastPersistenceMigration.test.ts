/**
 * @vitest-environment node
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';

// Only the unused backend client import is isolated. The real preferences,
// security settings and podcast storage entrypoints are exercised together.
vi.mock('./tier34/client', () => ({
  OAUTH_TOKEN_KEY: 'sandbox_oauth_token',
}));

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
const keys = [
  'sandbox_podcast_library',
  'sandbox_podcast_resume',
  'sandbox_podcast_playback_state_v1',
];
const feedId = 'feed-fictional';
const episodeA = `${feedId}:a`;
const episodeB = `${feedId}:b`;
type PodcastStore = typeof import('./podcastStorage');

function populate(store: PodcastStore): void {
  store.addSubscription({
    id: feedId,
    feedUrl: 'https://fictional.invalid/feed',
    title: 'Fictional programme',
    subscribedAt: 1,
  });
  store.saveEpisodesForFeed(feedId, [
    { id: episodeA, feedId, title: 'Episode A', audioUrl: 'https://fictional.invalid/a' },
    { id: episodeB, feedId, title: 'Episode B', audioUrl: 'https://fictional.invalid/b' },
  ]);
  store.saveEpisodeResumePosition(episodeA, 127);
  store.markEpisodePlayed(episodeB, 1000);
}

function expectReadback(store: PodcastStore): void {
  expect(store.loadSubscriptions().map((sub) => sub.id)).toEqual([feedId]);
  expect(store.loadEpisodesForFeed(feedId).map((episode) => episode.id)).toEqual([episodeA, episodeB]);
  expect(store.getEpisodeResumePosition(episodeA)).toBe(127);
  expect(store.isEpisodePlayed(episodeB)).toBe(true);
}

describe('podcast metadata follows the Data Persistence setting', () => {
  beforeEach(() => {
    // vitest.setup.ts resets both Storage doubles before each test.
    // Do not unstub all globals: those Storage doubles are suite-wide.
    vi.resetModules();
    vi.stubGlobal('window', new EventTarget());
  });

  afterAll(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });

  it('retains subscriptions and progress when persistence is enabled before reopening', async () => {
    const { saveSecuritySettings } = await import('./securitySettings');
    const store = await import('./podcastStorage');
    saveSecuritySettings({ dataPersistence: false });
    populate(store);
    expectReadback(store);
    for (const key of keys) {
      expect(sessionStorage.getItem(key)).not.toBeNull();
      expect(localStorage.getItem(key)).toBeNull();
    }

    saveSecuritySettings({ dataPersistence: true });
    for (const key of keys) {
      expect(sessionStorage.getItem(key)).toBeNull();
      expect(localStorage.getItem(key)).not.toBeNull();
    }

    sessionStorage.clear();
    vi.resetModules();
    expectReadback(await import('./podcastStorage'));
  });

  it('keeps the current session intact but removes its durable records when persistence is disabled', async () => {
    const { saveSecuritySettings } = await import('./securitySettings');
    const store = await import('./podcastStorage');
    saveSecuritySettings({ dataPersistence: true });
    populate(store);
    expectReadback(store);

    saveSecuritySettings({ dataPersistence: false });
    expectReadback(store);
    for (const key of keys) {
      expect(localStorage.getItem(key)).toBeNull();
      expect(sessionStorage.getItem(key)).not.toBeNull();
    }

    sessionStorage.clear();
    vi.resetModules();
    const reopened = await import('./podcastStorage');
    expect(reopened.loadSubscriptions()).toEqual([]);
    expect(reopened.getEpisodeResumePosition(episodeA)).toBe(0);
    expect(reopened.isEpisodePlayed(episodeB)).toBe(false);
  });

  it('leaves the existing theme migration and unrelated storage behaviour intact', async () => {
    const { saveSecuritySettings } = await import('./securitySettings');
    localStorage.setItem('sandbox_theme_tone', 'fictional-dark');
    localStorage.setItem('unrelated-fixture', 'unchanged');
    saveSecuritySettings({ dataPersistence: false });
    expect(localStorage.getItem('sandbox_theme_tone')).toBeNull();
    expect(sessionStorage.getItem('sandbox_theme_tone')).toBe('fictional-dark');
    expect(localStorage.getItem('unrelated-fixture')).toBe('unchanged');

    saveSecuritySettings({ dataPersistence: true });
    expect(sessionStorage.getItem('sandbox_theme_tone')).toBeNull();
    expect(localStorage.getItem('sandbox_theme_tone')).toBe('fictional-dark');
    expect(localStorage.getItem('unrelated-fixture')).toBe('unchanged');
  });
});
