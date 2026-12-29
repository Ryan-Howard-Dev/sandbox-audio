import { beforeEach, describe, expect, it, vi } from 'vitest';

type Payload = Record<string, unknown>;
const { mockPlay, mockEnqueue, mockStop, mockStatus, mockArtwork } = vi.hoisted(() => ({
  mockPlay: vi.fn(async (_payload: Payload) => ({ ok: true })),
  mockEnqueue: vi.fn(async (_payload: Payload) => ({ ok: true, stale: false })),
  mockStop: vi.fn(async () => ({ ok: true })),
  mockStatus: vi.fn(async () => ({ available: true, wired: true, message: 'fixture', queueEpoch: undefined as string | undefined })),
  mockArtwork: vi.fn(async (url?: string) => url),
}));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'android' } }));
vi.mock('./nativePluginHandles', () => ({ NativeExoPlayback: {
  playUrl: mockPlay, enqueueNext: mockEnqueue, stop: mockStop, getStatus: mockStatus,
} }));
vi.mock('./androidNativePlaybackSettings', () => ({
  loadAndroidNativePlaybackEnabled: () => true,
  loadAndroidUsbBitPerfectEnabled: () => false,
  loadAndroidWebViewCrossfadeEnabled: () => false,
}));
vi.mock('./sandboxSettings', () => ({ CROSSFADE_DURATION_SEC: 2 }));
vi.mock('./tier34/client', () => ({ appendSandboxClientQuery: (url: string) => url }));
vi.mock('./nativeExoStreamResolver', () => ({
  wrapGoogleStreamForExo: (url: string) => url,
  logSuspectPlaybackUrl: () => {},
}));
vi.mock('./batterySaverSettings', () => ({ isBatterySaverEnabled: () => false }));
vi.mock('./backgroundMedia', () => ({
  nextAndroidMediaMetadataRevision: () => 1,
  resolveAndroidForegroundArtworkUrl: mockArtwork,
}));

import { nativeExoEnqueueNextAccepted, nativeExoPlayUrl, nativeExoStop } from './androidNativePlayback';

function deferred() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => { release = resolve; });
  return { promise, release };
}
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const play = (queueEpoch: string, artworkUrl?: string) => nativeExoPlayUrl('file://synthetic-not-opened', {
  autoPlay: false, queueEpoch, artworkUrl, envelopeId: 'current',
});
const enqueue = (queueEpoch: string) => nativeExoEnqueueNextAccepted('file://synthetic-not-opened', {
  queueEpoch, envelopeId: 'next',
});

describe('native queue admission bridge', () => {
  beforeEach(async () => {
    mockPlay.mockReset().mockResolvedValue({ ok: true });
    mockEnqueue.mockReset().mockResolvedValue({ ok: true, stale: false });
    mockArtwork.mockReset().mockImplementation(async (url) => url);
    mockStatus.mockClear();
    await nativeExoStop();
    vi.clearAllMocks();
  });

  it('does not enqueue while artwork or native acknowledgement is delayed', async () => {
    const artwork = deferred();
    const ack = deferred();
    mockArtwork.mockImplementation(async (url) => { await artwork.promise; return url; });
    mockPlay.mockImplementation(async () => { await ack.promise; return { ok: true }; });
    const playing = play('play-first', 'fixture-art');
    const queued = enqueue('play-first');
    await flush();
    expect(mockPlay).not.toHaveBeenCalled();
    expect(mockEnqueue).not.toHaveBeenCalled();
    artwork.release();
    await flush();
    expect(mockPlay).toHaveBeenCalledTimes(1);
    expect(mockEnqueue).not.toHaveBeenCalled();
    ack.release();
    await playing;
    expect(await queued).toBe(true);
    expect(mockEnqueue).toHaveBeenCalledTimes(1);
  });

  it('holds an enqueue that arrives before its matching play', async () => {
    const queued = enqueue('enqueue-first');
    await flush();
    expect(mockEnqueue).not.toHaveBeenCalled();
    await play('enqueue-first');
    expect(await queued).toBe(true);
    expect(mockEnqueue).toHaveBeenCalledTimes(1);
  });

  it('does not dispatch a superseded artwork wait or queue request', async () => {
    const artwork = deferred();
    mockArtwork.mockImplementation(async (url) => { if (url === 'slow') await artwork.promise; return url; });
    const old = play('old', 'slow');
    const queued = enqueue('old');
    await flush();
    await play('new');
    artwork.release();
    await old;
    expect(await queued).toBe(false);
    expect(mockPlay).toHaveBeenCalledTimes(1);
    expect(mockPlay).toHaveBeenCalledWith(expect.objectContaining({ queueEpoch: 'new' }));
    expect(mockEnqueue).not.toHaveBeenCalled();
  });

  it('propagates rejected native enqueue without a stale retry', async () => {
    await play('rejected');
    mockEnqueue.mockResolvedValue({ ok: false, stale: true });
    expect(await enqueue('rejected')).toBe(false);
    expect(mockEnqueue).toHaveBeenCalledTimes(1);
  });
});
