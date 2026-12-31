import React, {useState} from 'react';
import {BookOpen, Headphones, Mic2} from 'lucide-react';
import type {PlaybackVisualKind} from '../spokenWordPlayback';
import {proxiedArtworkUrl} from '../displaySanitize';
import './SpokenWordArtwork.css';

export interface SpokenWordArtworkProps {
  kind: Exclude<PlaybackVisualKind,'music'>;
  title: string;
  subtitle?: string;
  artworkUrl?: string;
  size?: 'compact' | 'home' | 'tv' | 'widget';
  className?: string;
}

/** Spoken content must not inherit music's album-group artwork cache. */
export function resolveSpokenWordArtwork(
  identity: {artworkUrl?: string} | null | undefined,
  authoritativeArtwork?: string,
): string {
  const raw = identity?.artworkUrl?.trim() || authoritativeArtwork?.trim() || '';
  return raw ? (proxiedArtworkUrl(raw) ?? raw) : '';
}

/** A static, media-specific visual. The microphone motif is decorative, not a live waveform. */
export default function SpokenWordArtwork({kind,title,subtitle,artworkUrl,size='home',className=''}: SpokenWordArtworkProps) {
  const [failedArt,setFailedArt]=useState('');
  const art=artworkUrl?.trim()??'';
  const hasArt=Boolean(art&&art!==failedArt);
  const Icon=kind==='audiobook'?BookOpen:kind==='podcast'?Mic2:Headphones;
  const label=kind==='audiobook'?'Audiobook cover':kind==='podcast'?'Podcast episode artwork':'Audio artwork';
  return (
    <div
      className={`spoken-art spoken-art--${kind} spoken-art--${size} ${className}`.trim()}
      data-playback-kind={kind}
      data-testid={`spoken-art-${kind}`}
      role="img"
      aria-label={`${label}: ${title}`}
    >
      <div className="spoken-art-cover">
        {hasArt?<img src={art} alt="" onError={()=>setFailedArt(art)}/>:(
          <div className="spoken-art-placeholder" aria-hidden>
            <Icon className="spoken-art-icon" strokeWidth={1.5}/>
            {kind==='audiobook'? <span className="spoken-art-fallback-title">{title}</span>:null}
            {kind==='audiobook'&&subtitle? <span className="spoken-art-fallback-subtitle">{subtitle}</span>:null}
          </div>
        )}
      </div>
      <div className="spoken-art-caption" aria-hidden>
        <Icon strokeWidth={2}/><span>{kind==='audiobook'?'Reading room':kind==='podcast'?'Podcast studio':'Audio'}</span>
      </div>
    </div>
  );
}
