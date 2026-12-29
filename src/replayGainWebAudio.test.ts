import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaEnvelope } from './sandboxLayer1';
import {
  computePlaybackGainDb,
  FALLBACK_LUFS_GAIN_DB,
  resolveWebAudioPlaybackGainDb,
} from './replayGainPlayback';
import { parseReplayGainTagDb } from './replayGainIngest';
import { PlaybackCrossfadeRouter } from './playbackCrossfade';

const fixture = vi.hoisted(() => ({
  diagnostics: {} as Record<string, unknown>,
  gains: [] as Array<{ gain: { value: number } }>,
  reads: [] as string[],
  rows: {} as Record<string, Record<string, unknown>>,
}));

vi.mock('./sandboxSettings', () => ({
  CROSSFADE_DURATION_SEC: 2,
  loadCrossfadeEnabled: () => false,
  loadSandboxSonicEnabled: () => false,
}));
vi.mock('./podcastSettings', () => ({ loadPodcastVoiceBoostEnabled: () => false }));
vi.mock('./podcastVoiceBoost', () => ({
  PodcastVoiceBoostChain: class {},
  resolveVoiceBoostEnabled: () => false,
}));
vi.mock('./speechClarity', () => ({
  PODCAST_CLARITY: {},
  speechClarityProfileFor: () => null,
}));
vi.mock('./sandboxSonic', () => ({
  SandboxSonicChain: class {},
  detectSonicOutputRoute: async () => null,
}));
vi.mock('./playbackDiagnostics', () => ({
  updatePlaybackDiagnostics: (value: Record<string, unknown>) => {
    Object.assign(fixture.diagnostics, value);
  },
}));
vi.mock('./earSafety', () => ({ resetEarSafetySession: () => {} }));

function envelope(id: string, replayGainDb?: number | null,
  provider: MediaEnvelope['provider'] = 'local-vault'): MediaEnvelope {
  return {
    envelopeId: `local-${id}`, sourceId: id, provider, replayGainDb,
    title: 'Synthetic metadata fixture', artist: 'Fixture artist',
    url: '', durationSeconds: 180, transport: 'element-src',
  };
}

function makeGainNode() {
  const gain = { value: 1, setValueAtTime(value: number) { this.value = value; } };
  const node = { gain, connect() {}, disconnect() {} };
  fixture.gains.push(node);
  return node;
}

class FixtureAudioContext {
  currentTime = 0;
  destination = {};
  createGain() { return makeGainNode(); }
}

async function applyGain(router: PlaybackCrossfadeRouter, track: MediaEnvelope, expected: number) {
  const gain = await resolveWebAudioPlaybackGainDb(track);
  expect(gain).toBe(expected);
  router.setResolvedReplayGainDb(gain);
  expect(fixture.diagnostics.replayGainDb).toBe(expected);
  expect(fixture.gains[0]!.gain.value).toBeCloseTo(Math.pow(10, expected / 20), 10);
}

describe('Web Audio ReplayGain provenance', () => {
  beforeEach(() => {
    fixture.diagnostics = {}; fixture.gains = []; fixture.reads = []; fixture.rows = {};
    vi.stubGlobal('AudioContext', FixtureAudioContext);
    vi.stubGlobal('indexedDB', {
      open(name: string, version?: number) {
        expect(name).toBe('SandboxMusicCoreDB'); expect(version).toBeUndefined();
        const request = {
          onsuccess: undefined as (() => void) | undefined,
          result: {
            close() {},
            transaction(store: string, mode: string) {
              expect(store).toBe('tracks'); expect(mode).toBe('readonly');
              return { objectStore: () => ({
                get(id: string) {
                  fixture.reads.push(id);
                  const read = { result: fixture.rows[id], onsuccess: undefined as (() => void) | undefined };
                  queueMicrotask(() => read.onsuccess?.());
                  return read;
                },
              }) };
            },
          },
        };
        queueMicrotask(() => request.onsuccess?.());
        return request;
      },
    });
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('applies authoritative 0 dB as unity', async () => {
    fixture.rows.a = { trackGainDb: 0 };
    await applyGain(new PlaybackCrossfadeRouter(), envelope('a'), 0);
    expect(fixture.reads).toEqual(['a']);
  });
  it('does not let a legacy envelope zero obscure stored unity', async () => {
    fixture.rows.a = { trackGainDb: 0 };
    await applyGain(new PlaybackCrossfadeRouter(), envelope('a', 0), 0);
  });
  it('prefers authoritative locker gain over stale envelope gain', async () => {
    fixture.rows.a = { trackGainDb: 0 };
    await applyGain(new PlaybackCrossfadeRouter(), envelope('a', -5), 0);
  });
  it('uses the fallback for a row without gain metadata', async () => {
    fixture.rows.a = {};
    await applyGain(new PlaybackCrossfadeRouter(), envelope('a'), FALLBACK_LUFS_GAIN_DB);
  });
  it('does not treat legacy peak dBFS as a loudness correction', async () => {
    fixture.rows.a = { replayGainDb: -18.2 };
    await applyGain(new PlaybackCrossfadeRouter(), envelope('a'), FALLBACK_LUFS_GAIN_DB);
  });
  it('preserves negative authoritative gain', async () => {
    fixture.rows.a = { trackGainDb: -7.5 };
    await applyGain(new PlaybackCrossfadeRouter(), envelope('a'), -7.5);
  });
  it('preserves non-locker zero fallback without opening the locker', async () => {
    await applyGain(new PlaybackCrossfadeRouter(), envelope('a', 0, 'stream-proxy'), FALLBACK_LUFS_GAIN_DB);
    expect(fixture.reads).toEqual([]);
  });
  it('preserves a nonzero non-locker envelope gain', async () => {
    await applyGain(new PlaybackCrossfadeRouter(), envelope('a', -6.5, 'stream-proxy'), -6.5);
    expect(fixture.reads).toEqual([]);
  });
  it('retains nonzero legacy envelope gain if no locker row exists', async () => {
    await applyGain(new PlaybackCrossfadeRouter(), envelope('a', -2.5), -2.5);
  });
  it('rejects non-finite stored gain', async () => {
    fixture.rows.a = { trackGainDb: NaN };
    await applyGain(new PlaybackCrossfadeRouter(), envelope('a'), FALLBACK_LUFS_GAIN_DB);
  });
  it('preserves ingest zero and legacy router compatibility', () => {
    expect(parseReplayGainTagDb('0.00 dB')).toBe(0);
    expect(computePlaybackGainDb(0)).toBe(FALLBACK_LUFS_GAIN_DB);
    const router = new PlaybackCrossfadeRouter();
    router.setReplayGainDb(0);
    expect(fixture.diagnostics.replayGainDb).toBe(FALLBACK_LUFS_GAIN_DB);
    expect(fixture.gains[0]!.gain.value).toBeCloseTo(Math.pow(10, FALLBACK_LUFS_GAIN_DB / 20), 10);
  });
  it('transitions unity → missing → negative → unity on one graph', async () => {
    fixture.rows = { a: { trackGainDb: 0 }, b: {}, c: { trackGainDb: -7.5 } };
    const router = new PlaybackCrossfadeRouter();
    await applyGain(router, envelope('a'), 0);
    const originalNode = fixture.gains[0];
    await applyGain(router, envelope('b'), FALLBACK_LUFS_GAIN_DB);
    await applyGain(router, envelope('c'), -7.5);
    await applyGain(router, envelope('a'), 0);
    expect(fixture.gains[0]).toBe(originalNode);
    expect(fixture.gains).toHaveLength(2);
  });
});
