import { describe, expect, it } from 'vitest';
import type { MediaEnvelope } from './sandboxLayer1';
import { resolveMobileNowPlayingContent } from './mobileNowPlayingContent';
import { resolvePlaybackFidelityLabel } from './trackFidelityLabel';

const t = (key: string, params?: Record<string, string | number>) =>
  params?.format ? `${params.format} lossless` : key;
function envelope(envelopeId: string, extra: Partial<MediaEnvelope> = {}): MediaEnvelope {
  return {
    envelopeId,
    title: 'Sample',
    artist: 'Sample narrator',
    url: 'https://example.invalid/sample.mp3',
    durationSeconds: 120,
    provider: 'local-vault',
    transport: 'element-src',
    sourceId: 'sample',
    mimeType: 'audio/mpeg',
    ...extra,
  };
}

function presentation(envelopeId: string, isPodcast?: boolean, extra?: Partial<MediaEnvelope>) {
  const env = envelope(envelopeId, extra);
  const content = resolveMobileNowPlayingContent(env.envelopeId, isPodcast, 'HTTP');
  return {
    showLyrics: content.showLyrics,
    fidelity: resolvePlaybackFidelityLabel(env, { streamLabel: content.fidelityStreamLabel, t }),
  };
}

describe('mobile Now Playing content presentation', () => {
  it('hides music lyrics and unhelpful HTTP fallback for device library audiobooks', () => {
    expect(presentation('audiobook:local-1')).toEqual({ showLyrics: false, fidelity: null });
  });
  it('applies the same rule to catalog audiobooks', () => {
    expect(presentation('audiobook-catalog:sample:1')).toEqual({ showLyrics: false, fidelity: null });
  });
  it('preserves recognized podcast content even when the source id is opaque', () => {
    expect(presentation('remote-opaque', true)).toEqual({ showLyrics: false, fidelity: null });
    expect(presentation('podcast:feed:episode')).toEqual({ showLyrics: false, fidelity: null });
  });
  it('shows a measured spoken-word bitrate rather than hiding audio quality', () => {
    expect(presentation('audiobook:local-2', false, { bitrateKbps: 64 })).toEqual({
      showLyrics: false, fidelity: 'MP3 · 64 kbps',
    });
  });
  it('retains factual lossless format, sample depth and rate', () => {
    expect(presentation('audiobook:local-3', false, {
      mimeType: 'audio/flac', url: 'file:///sample.flac', bitsPerSample: 24, sampleRateHz: 96000,
    })).toEqual({ showLyrics: false, fidelity: 'FLAC 24-bit 96 kHz' });
  });
  it('keeps the original music lyric control and source fallback', () => {
    expect(presentation('local-music-1')).toEqual({ showLyrics: true, fidelity: 'HTTP' });
    expect(presentation('local-music-2', false, { bitrateKbps: 256 })).toEqual({
      showLyrics: true, fidelity: 'MP3 · 256 kbps',
    });
  });
});
