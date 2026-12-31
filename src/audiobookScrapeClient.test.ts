import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { searchAudiobooks4soulClient } from './audiobookScrapeClient';
import { clearScrapeIndexCaches } from '../tier34-server/lib/audiobookScrapeCore';

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'tier34-server', 'fixtures');
const soulSearchHtml = readFileSync(join(fixtureDir, 'audiobooks4soul-catalog.snippet.html'), 'utf8');
const soul = 'https://audiobooks4soul.com';
const searchUrl = `${soul}/?s=gatsby`;
const fallbackUrls = [`${soul}/`, `${soul}/audiobooks/`, `${soul}/category/audiobooks/`, `${soul}/sitemap.xml`];
const challengeHtml = `<html><title>Just a moment</title>Cloudflare
  <a href="${soul}/fake-gatsby/">Fake Gatsby</a></html>`;

describe('searchAudiobooks4soulClient', () => {
  // Keep the real parser, index and provider implementation. Only HTTP and the
  // deliberate pacing clock are controlled; the cold import is collected before
  // Vitest starts its unchanged five-second per-test timeout.
  const requests: string[] = [];
  const responses = new Map<string, string>();

  beforeEach(() => {
    requests.length = 0;
    responses.clear();
    responses.set(searchUrl, soulSearchHtml);
    clearScrapeIndexCaches();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const key = String(url);
      requests.push(key);
      const html = responses.get(key);
      return html === undefined
        ? new Response('', { status: 404 })
        : new Response(html, { status: 200, headers: { 'content-type': 'text/html' } });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    clearScrapeIndexCaches();
  });

  async function finishPacedFallback() {
    // Initial search and first fallback request occur without a pacing wait.
    await vi.advanceTimersByTimeAsync(0);
    expect(requests).toEqual([searchUrl, fallbackUrls[0]]);
    for (let i = 1; i < fallbackUrls.length; i += 1) {
      // Preserve all three actual 250ms waits: no request before the boundary,
      // the exact next request at the boundary, and no real-world sleeping.
      await vi.advanceTimersByTimeAsync(249);
      expect(requests).toEqual([searchUrl, ...fallbackUrls.slice(0, i)]);
      await vi.advanceTimersByTimeAsync(1);
      expect(requests).toEqual([searchUrl, ...fallbackUrls.slice(0, i + 1)]);
    }
  }

  it('returns original parsed search books with a correctly paced 404 fallback', async () => {
    const pending = searchAudiobooks4soulClient('gatsby', 5);
    await finishPacedFallback();
    const books = await pending;

    // Stronger assertions over the original fixture and original requested limit.
    expect(books.length).toBeGreaterThan(0);
    expect(books.some((b) => /gatsby/i.test(b.title))).toBe(true);
    expect(books[0]?.source).toBe('audiobooks4soul');
    expect(books.map((b) => b.title)).toEqual(['The Great Gatsby', 'Pride and Prejudice']);
    expect(books.every((b) => b.source === 'audiobooks4soul')).toBe(true);
    expect(requests).toEqual([searchUrl, ...fallbackUrls]);
  });

  it('honours the requested limit and avoids warming an unnecessary fallback index', async () => {
    const books = await searchAudiobooks4soulClient('gatsby', 1);
    expect(books).toHaveLength(1);
    expect(books[0]?.title).toBe('The Great Gatsby');
    expect(books[0]?.source).toBe('audiobooks4soul');
    expect(requests).toEqual([searchUrl]);
  });

  it('merges a thin result with real fallback parsing, deduplicates, rejects challenge HTML and reuses its index', async () => {
    responses.set(fallbackUrls[0]!, soulSearchHtml +
      `<a href="${soul}/another-gatsby/">Another Gatsby</a>`);
    responses.set(fallbackUrls[1]!, challengeHtml);
    const pending = searchAudiobooks4soulClient('gatsby', 5);
    await finishPacedFallback();
    const books = await pending;
    expect(books.map((b) => b.title)).toEqual(['The Great Gatsby', 'Pride and Prejudice', 'Another Gatsby']);
    expect(books.map((b) => b.detailUrl)).not.toContain(`${soul}/fake-gatsby/`);

    requests.length = 0;
    const cachedBooks = await searchAudiobooks4soulClient('gatsby', 5);
    expect(cachedBooks).toEqual(books);
    expect(requests).toEqual([searchUrl]);
  });

  it('returns no books for a challenge plus unavailable fallbacks', async () => {
    responses.set(searchUrl, challengeHtml);
    const pending = searchAudiobooks4soulClient('gatsby', 5);
    await finishPacedFallback();
    expect(await pending).toEqual([]);
    expect(requests).toEqual([searchUrl, ...fallbackUrls]);
  });

  it('returns no books or HTTP requests for a short trimmed query', async () => {
    expect(await searchAudiobooks4soulClient(' x ', 5)).toEqual([]);
    expect(requests).toEqual([]);
  });
});
