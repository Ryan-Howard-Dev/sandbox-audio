import type { MediaEnvelope } from './sandboxLayer1';
import { resolveWebAudioPlaybackGainDb } from './replayGainPlayback';

/**
 * Prebuffer metadata is projected into a stream envelope for URL resolution.
 * Recover only the canonical locker ID (local-<row id>) for gain lookup,
 * without changing the stream routing envelope or guessing from title/artist.
 */
export function resolveNativePrebufferGainDb(envelope: MediaEnvelope): Promise<number> {
  const id = envelope.envelopeId?.startsWith('local-')
    ? envelope.envelopeId.slice('local-'.length).trim()
    : '';
  const gainEnvelope: MediaEnvelope = id
    ? { ...envelope, provider: 'local-vault', sourceId: id }
    : envelope;
  return resolveWebAudioPlaybackGainDb(gainEnvelope);
}
