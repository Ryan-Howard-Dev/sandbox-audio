import React from 'react';
import { useSupportingOpenVinylTone } from '../stations/useSupportingOpenVinylTone';
import '../components/RecoveryOpenVinyl.css';

export function StationChunkFallback() {
  const tone = useSupportingOpenVinylTone();
  return (
    <div
      className="ov-recovery-surface flex flex-1 items-center justify-center min-h-[12rem] text-[var(--text-dim)]"
      data-ov-recovery-tone={tone}
      aria-busy="true"
      aria-label="Loading"
    >
      <span className="font-mono text-xs uppercase tracking-widest animate-pulse">
        Loading…
      </span>
    </div>
  );
}
