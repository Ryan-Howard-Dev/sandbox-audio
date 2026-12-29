import { useEffect, useRef, useState } from 'react';

type Anchor = {
  timeSeconds: number;
  atMs: number;
  playing: boolean;
};

/**
 * Smooth playback clock for lyrics — interpolates between host sync heartbeats on remotes.
 */
export function useLyricsPlaybackClock(
  currentTimeSeconds: number,
  isPlaying: boolean,
  enabled = true,
): number {
  const anchorRef = useRef<Anchor>({
    timeSeconds: currentTimeSeconds,
    atMs: performance.now(),
    playing: isPlaying,
  });

  useEffect(() => {
    anchorRef.current = {
      timeSeconds: currentTimeSeconds,
      atMs: performance.now(),
      playing: isPlaying,
    };
  }, [currentTimeSeconds, isPlaying]);

  const [playbackMs, setPlaybackMs] = useState(() => currentTimeSeconds * 1000);

  useEffect(() => {
    if (!enabled || !isPlaying) return;
    let active = true;
    let raf = 0;
    const tick = () => {
      if (!active) return;
      const { timeSeconds, atMs, playing } = anchorRef.current;
      const elapsed = playing ? (performance.now() - atMs) / 1000 : 0;
      setPlaybackMs((timeSeconds + elapsed) * 1000);
      raf = requestAnimationFrame(tick);
    };
    // Refresh immediately on activation instead of displaying a hidden/paused snapshot.
    tick();
    return () => {
      active = false;
      cancelAnimationFrame(raf);
    };
  }, [enabled, isPlaying]);

  return enabled && isPlaying ? playbackMs : currentTimeSeconds * 1000;
}
