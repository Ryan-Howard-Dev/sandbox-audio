import { usesIntervalSeekTransport } from './spokenWordPlayback';

/** Mobile Now Playing content controls and truthful audio-quality fallback. */
export function resolveMobileNowPlayingContent(
  envelopeId: string | null | undefined,
  isPodcast: boolean | undefined,
  fallbackStreamLabel: string | null,
): { showLyrics: boolean; fidelityStreamLabel: string | null } {
  const spokenWord = Boolean(isPodcast) || usesIntervalSeekTransport(envelopeId);
  return {
    showLyrics: !spokenWord,
    fidelityStreamLabel: spokenWord ? null : fallbackStreamLabel,
  };
}
