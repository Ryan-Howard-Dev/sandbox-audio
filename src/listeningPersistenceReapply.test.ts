/** @vitest-environment node */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DATA_PERSISTENCE_KEY } from './securitySettings';
import { reviewLegacyListeningStorage as review, reapplyLegacyListeningStorage as apply } from './listeningPersistenceReapply';

vi.mock('./tier34/client', () => ({ OAUTH_TOKEN_KEY: 'sandbox_oauth_token' }));

const audiobook = 'sandbox_audiobook_progress_v1';
const podcast = 'sandbox_podcast_resume';
const older = '{"audiobook:fictional":{"offsetSeconds":22}}';
const newer = '{"audiobook:fictional":{"offsetSeconds":77}}';
const episode = '{"fictional-episode":5}';

describe('explicit legacy listening data reapplication', () => {
  beforeEach(() => {
    localStorage.setItem(DATA_PERSISTENCE_KEY, 'false');
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('is read-only until confirmed, then moves a lone or identical durable copy', () => {
    localStorage.setItem(audiobook, older);
    localStorage.setItem(podcast, episode);
    sessionStorage.setItem(podcast, episode);
    const reviewed = review();
    expect(reviewed.remaining).toBe(2);
    expect(apply(reviewed, false)).toMatchObject({ status: 'cancelled', moved: 0, remaining: 2 });
    expect(localStorage.getItem(audiobook)).toBe(older);
    expect(sessionStorage.getItem(audiobook)).toBeNull();

    expect(apply(reviewed, true)).toMatchObject({ status: 'complete', moved: 2, remaining: 0 });
    expect(localStorage.getItem(audiobook)).toBeNull();
    expect(localStorage.getItem(podcast)).toBeNull();
    expect(sessionStorage.getItem(audiobook)).toBe(older);
    expect(sessionStorage.getItem(podcast)).toBe(episode);
  });

  it('refuses the entire action on conflicting data and leaves all copies byte-identical', () => {
    localStorage.setItem(audiobook, older);
    sessionStorage.setItem(audiobook, newer);
    localStorage.setItem(podcast, episode);
    expect(apply(review(), true)).toMatchObject({ status: 'blocked', moved: 0, remaining: 2, conflicts: 1 });
    expect(localStorage.getItem(audiobook)).toBe(older);
    expect(sessionStorage.getItem(audiobook)).toBe(newer);
    expect(localStorage.getItem(podcast)).toBe(episode);
    expect(sessionStorage.getItem(podcast)).toBeNull();
  });

  it('does not move a stale reviewed snapshot', () => {
    localStorage.setItem(audiobook, older);
    const reviewed = review();
    localStorage.setItem(audiobook, newer);
    expect(apply(reviewed, true)).toMatchObject({ status: 'changed', moved: 0, remaining: 1 });
    expect(localStorage.getItem(audiobook)).toBe(newer);
    expect(sessionStorage.getItem(audiobook)).toBeNull();
  });

  it('durable records remain untouched if the session write fails', () => {
    localStorage.setItem(audiobook, older);
    const reviewed = review();
    vi.spyOn(sessionStorage, 'setItem').mockImplementation(() => { throw new Error('fictional failure'); });
    expect(apply(reviewed, true)).toMatchObject({ status: 'partial', moved: 0, remaining: 1 });
    expect(localStorage.getItem(audiobook)).toBe(older);
    expect(sessionStorage.getItem(audiobook)).toBeNull();
  });

  it('retains an identical durable backup when its removal fails', () => {
    localStorage.setItem(audiobook, older);
    const reviewed = review();
    vi.spyOn(localStorage, 'removeItem').mockImplementation(() => { throw new Error('fictional failure'); });
    expect(apply(reviewed, true)).toMatchObject({ status: 'partial', moved: 0, remaining: 1 });
    expect(localStorage.getItem(audiobook)).toBe(older);
    expect(sessionStorage.getItem(audiobook)).toBe(older);
  });

  it('does not change unrelated settings or current session-only records', () => {
    localStorage.setItem(audiobook, older);
    localStorage.setItem('sandbox_theme_tone', 'dark');
    sessionStorage.setItem('sandbox_theme_tone', 'light');
    sessionStorage.setItem(podcast, episode);
    expect(apply(review(), true).status).toBe('complete');
    expect(localStorage.getItem('sandbox_theme_tone')).toBe('dark');
    expect(sessionStorage.getItem('sandbox_theme_tone')).toBe('light');
    expect(sessionStorage.getItem(podcast)).toBe(episode);
  });
});
