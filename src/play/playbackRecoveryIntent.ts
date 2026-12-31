/** A failure may be prepared/reported while paused, but restart requires an active playback request. */
export interface FailureHealTransport {
  hasPlaybackIntent: () => boolean;
  primePlaybackGesture: () => void;
  play: (options?: { userGesture?: boolean }) => Promise<void>;
}

export async function primePlaybackIfRequested(transport: FailureHealTransport, options?: { userGesture?: boolean }): Promise<boolean> {
  if (!transport.hasPlaybackIntent()) return false;
  transport.primePlaybackGesture();
  if (!transport.hasPlaybackIntent()) return false;
  await transport.play(options);
  return transport.hasPlaybackIntent();
}

export function primeFailedHealIfRequested(transport: FailureHealTransport): Promise<boolean> {
  return primePlaybackIfRequested(transport);
}
