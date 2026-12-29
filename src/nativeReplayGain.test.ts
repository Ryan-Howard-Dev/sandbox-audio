import { describe, expect, it, vi } from 'vitest';
import type { MediaEnvelope } from './sandboxLayer1';

const { resolveGain } = vi.hoisted(() => ({
  resolveGain: vi.fn(async (_envelope: MediaEnvelope) => 0),
}));
vi.mock('./replayGainPlayback', () => ({ resolveWebAudioPlaybackGainDb: resolveGain }));

import { resolveNativePrebufferGainDb } from './nativeReplayGain';

function envelope(id: string): MediaEnvelope {
  return { envelopeId: id, sourceId: id, title: 'Fixture', artist: 'Fixture',
    url: 'file://synthetic-not-opened', durationSeconds: 180,
    provider: 'stream-proxy', transport: 'element-src' };
}
describe('native prebuffer gain identity', () => {
  it('uses the canonical locker row without mutating stream routing metadata', async () => {
    const track = envelope('local-row-1');
    expect(await resolveNativePrebufferGainDb(track)).toBe(0);
    expect(resolveGain).toHaveBeenLastCalledWith({ ...track, provider: 'local-vault', sourceId: 'row-1' });
    expect(track.provider).toBe('stream-proxy');
    expect(track.sourceId).toBe('local-row-1');
  });
  it('does not infer a locker row for a nonlocal envelope', async () => {
    const track = envelope('remote-row-1');
    await resolveNativePrebufferGainDb(track);
    expect(resolveGain).toHaveBeenLastCalledWith(track);
  });
});
