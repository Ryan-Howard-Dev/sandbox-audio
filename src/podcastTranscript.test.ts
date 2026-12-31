import { describe, expect, it, beforeAll, afterAll, vi } from 'vitest';
import { parseWhisperJsonOutput } from '../tier34-server/lib/whisperRunner';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

describe('whisperRunner', () => {
  it('parses openai-whisper JSON segments', () => {
    const raw = JSON.stringify({
      text: 'Hello underground radio.',
      language: 'en',
      segments: [
        { start: 0, end: 1.2, text: 'Hello' },
        { start: 1.2, end: 2.8, text: 'underground radio.' },
      ],
    });
    const parsed = parseWhisperJsonOutput(raw);
    expect(parsed?.text).toContain('underground');
    expect(parsed?.segments).toHaveLength(2);
    expect(parsed?.language).toBe('en');
  });
});

describe('podcastTranscriptStorage search', () => {
  let prev: string | undefined;
  let storage: string | undefined;
  let transcriptStorage: typeof import('../tier34-server/lib/podcastTranscriptStorage');

  beforeAll(async () => {
    prev = process.env.TIER34_STORAGE_PATH;
    storage = mkdtempSync(join(tmpdir(), 'sandbox-transcript-test-'));
    process.env.TIER34_STORAGE_PATH = storage;
    // lockerPaths captures the storage root at module evaluation. Set the
    // isolated root before importing storage, including any cached dependency.
    vi.resetModules();
    transcriptStorage = await import('../tier34-server/lib/podcastTranscriptStorage');
    transcriptStorage.savePodcastTranscript({
      episodeId: 'feed-test:ep-1',
      feedId: 'feed-test',
      feedTitle: 'Off Grid Hour',
      episodeTitle: 'Solar mesh networks',
      blobHash: 'a'.repeat(64),
      text: 'We discuss mesh networking and privacy first podcast hosting without cloud APIs.',
      segments: [],
      transcribedAt: Date.now(),
      model: 'base',
      status: 'complete',
    });
  });

  afterAll(() => {
    if (prev !== undefined) process.env.TIER34_STORAGE_PATH = prev;
    else delete process.env.TIER34_STORAGE_PATH;
    if (storage && existsSync(storage)) rmSync(storage, { recursive: true, force: true });
    vi.resetModules();
  });

  it('finds episodes by transcript tokens', () => {
    const transcriptDir = join(storage!, 'podcast-transcripts');
    expect(transcriptStorage.getTranscriptStatus(true, false, 'base').storageRoot).toBe(transcriptDir);
    expect(existsSync(join(transcriptDir, 'feed-test:ep-1.json'))).toBe(true);
    expect(existsSync(join(transcriptDir, 'index.json'))).toBe(true);
    const hits = transcriptStorage.searchPodcastTranscripts('mesh privacy', 5);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits[0]?.episodeTitle).toBe('Solar mesh networks');
    expect(hits[0]?.snippet.toLowerCase()).toContain('mesh');
  });
});
