/** @vitest-environment jsdom */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./tvDetection', () => ({ detectTVPlatform: () => true }));
vi.mock('./displaySanitize', () => ({ proxiedArtworkUrl: (value: string) => value }));
vi.mock('./heroDisplaySettings', () => ({
  applyHeroDisplayFromSettingsEvent: vi.fn(),
  loadHeroDisplayMode: () => 'vinyl',
  resolveHeroShowShades: () => false,
}));
vi.mock('./hooks/useTrackUniverseStyle', () => ({
  useTrackUniverseStyle: () => ({ universeStyle: {}, isArtDriven: false, isMonochrome: false }),
}));
vi.mock('./vinylVisualSettings', () => ({
  useVinylVisualStyle: () => ({ cssVars: {}, vinylClass: '' }),
}));
vi.mock('./components/VinylHero', () => ({
  default: () => React.createElement('span', { 'data-test': 'vinyl' }),
}));

import TVHomeView from './stations/TVHomeView';
import TVPlaybackView from './stations/TVPlaybackView';
import TVNavigation, { shouldOpenNavOnArrowLeft } from './components/TVNavigation';
import TVQueuePanel from './components/TVQueuePanel';
import type { MediaEnvelope } from './sandboxLayer1';

let host: HTMLDivElement;
let root: Root;
const event = (target: Element, key: string) => {
  const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
  act(() => target.dispatchEvent(e));
  return e;
};
const button = (label: string) => host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!;
const mount = (node: React.ReactNode) => act(() => root.render(node));
const makeEnvelope = (envelopeId: string): MediaEnvelope => ({ envelopeId, title: 'Fixture episode', artist: 'Fixture host', url: 'https://example.invalid/silence.wav', durationSeconds: 180, provider: 'https', transport: 'element-src', sourceId: 'fixture' });

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div');
  host.className = 'shell-root shell-root--tv';
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

describe('TV-specific Open Vinyl behavioural contracts', () => {
  it('moves within a Home row without opening nav, preserves row-relative column, and avoids focus theft on playback ticks', () => {
    const props = {
      continueListening: [
        { id: 'a', title: 'A', subtitle: 'one' },
        { id: 'b', title: 'B', subtitle: 'two' },
      ],
      recentlyAdded: [
        { id: 'c', title: 'C', subtitle: 'three' },
        { id: 'd', title: 'D', subtitle: 'four' },
      ],
      playlists: [], collections: [], onSelect: vi.fn(), onOpenPlayback: vi.fn(),
      nowPlaying: { id: 'now', title: 'Now', subtitle: 'host' },
    };
    mount(React.createElement(TVHomeView, props));
    const a = host.querySelector<HTMLElement>('[data-id="a"]')!;
    const b = host.querySelector<HTMLElement>('[data-id="b"]')!;
    const d = host.querySelector<HTMLElement>('[data-id="d"]')!;
    expect(document.activeElement).toBe(a);
    expect(event(a, 'ArrowRight').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(b);
    expect(event(b, 'ArrowDown').defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(d);
    mount(React.createElement(TVHomeView, {...props, isPlaying: true}));
    expect(document.activeElement).toBe(d);
    event(d, 'ArrowUp');
    event(b, 'ArrowLeft');
    expect(document.activeElement).toBe(a);
    expect(event(a, 'ArrowLeft').defaultPrevented).toBe(false);
    expect(shouldOpenNavOnArrowLeft(a)).toBe(true);
  });

  it('drawer arrows move focus without selecting or closing; Enter confirms once', () => {
    const select = vi.fn(), toggle = vi.fn();
    mount(React.createElement(TVNavigation, { activeStation:'home', isOpen:true, onSelectStation:select, onToggleOpen:toggle }));
    const home = host.querySelector<HTMLButtonElement>('[data-tv-station="home"]')!;
    const discover = host.querySelector<HTMLButtonElement>('[data-tv-station="discover"]')!;
    expect(document.activeElement).toBe(home);
    event(home, 'ArrowDown');
    expect(document.activeElement).toBe(discover);
    expect(select).not.toHaveBeenCalled();
    expect(toggle).not.toHaveBeenCalled();
    event(discover, 'Enter');
    expect(select).toHaveBeenCalledExactlyOnceWith('discover');
    expect(toggle).toHaveBeenCalledExactlyOnceWith(false);
  });

  it('open drawer traps Tab and Shift-Tab without selecting, and closed drawer leaves Tab alone', () => {
    const select = vi.fn(), toggle = vi.fn();
    const props = {activeStation:'home' as const,isOpen:true,onSelectStation:select,onToggleOpen:toggle};
    const outside = document.createElement('button'); outside.textContent='Playback'; document.body.append(outside); outside.focus();
    try {
      mount(React.createElement(TVNavigation, props));
      const stations=Array.from(host.querySelectorAll<HTMLButtonElement>('button[data-tv-station]'));
      const home=stations[0]!,last=stations.at(-1)!;
      expect(document.activeElement).toBe(home);
      const key=(target:HTMLElement, shiftKey=false)=>{
        const e=new KeyboardEvent('keydown',{key:'Tab',shiftKey,bubbles:true,cancelable:true});
        act(()=>target.dispatchEvent(e));return e;
      };
      expect(key(home,true).defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(last);
      expect(key(last).defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(home);
      expect(key(home).defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(stations[1]);
      expect(select).not.toHaveBeenCalled();expect(toggle).not.toHaveBeenCalled();
      mount(React.createElement(TVNavigation,{...props,isOpen:false}));
      expect(document.activeElement).toBe(outside);
      expect(key(outside).defaultPrevented).toBe(false);
    } finally { outside.remove(); }
  });

  it('shows direct spoken-word station entries only when their actual feature flags allow them', () => {
    const select = vi.fn(), toggle = vi.fn();
    const props = { activeStation: 'home' as const, isOpen: true, onSelectStation: select, onToggleOpen: toggle };
    mount(React.createElement(TVNavigation, {...props, discoverEnabled:false, podcastsEnabled:false, audiobooksEnabled:true}));
    expect(host.querySelector('[data-tv-station="discover"]')).toBeNull();
    expect(host.querySelector('[data-tv-station="podcasts"]')).toBeNull();
    const book = host.querySelector<HTMLButtonElement>('[data-tv-station="audiobooks"]')!;
    expect(book).not.toBeNull();
    event(host.querySelector('[data-tv-station="home"]')!, 'ArrowDown');
    event(host.querySelector('[data-tv-station="locker"]')!, 'ArrowDown');
    expect(document.activeElement).toBe(book);
    event(book, 'Enter');
    expect(select).toHaveBeenCalledExactlyOnceWith('audiobooks');
    mount(React.createElement(TVNavigation, {...props, activeStation:'podcasts', podcastsEnabled:true, audiobooksEnabled:false}));
    const podcast = host.querySelector<HTMLButtonElement>('[data-tv-station="podcasts"]')!;
    expect(podcast.getAttribute('aria-current')).toBe('page');
    expect(host.querySelector('[data-tv-station="audiobooks"]')).toBeNull();
  });

  it('TV seek range owns left/right; transport has explicit vertical and horizontal focus', () => {
    const play = vi.fn(), queue = vi.fn();
    const props = {
      title:'Fixture', artist:'Host', albumArt:'', envelope:makeEnvelope('local-1'), state:'Ready' as const, isPlaying:false,
      currentTimeSeconds:30,durationSeconds:180,shuffleOn:false,repeatMode:'none' as const,
      queueCount:1,castActive:false,onTogglePlay:play,onSkipBack:vi.fn(),onSkipForward:vi.fn(),
      onShuffleToggle:vi.fn(),onRepeatCycle:vi.fn(),onSeek:vi.fn(),onOpenQueue:queue,onOpenCast:vi.fn(),onBack:vi.fn(),
    };
    mount(React.createElement(TVPlaybackView, props));
    const playButton = button('Play');
    const range = host.querySelector<HTMLInputElement>('input[type="range"]')!;
    expect(document.activeElement).toBe(playButton);
    event(playButton,'ArrowUp');
    expect(document.activeElement).toBe(range);
    expect(event(range,'ArrowLeft').defaultPrevented).toBe(false);
    expect(shouldOpenNavOnArrowLeft(range)).toBe(false);
    event(range,'ArrowDown');
    expect(document.activeElement).toBe(playButton);
    event(playButton,'ArrowRight');
    expect(document.activeElement).toBe(button('Next'));
    expect(host.querySelector('[data-test="vinyl"]')).not.toBeNull();
    for (const id of ['podcast:feed:e1','audiobook:local-1','audiobook-catalog:librivox:1:2']) {
      mount(React.createElement(TVPlaybackView, {...props,envelope:makeEnvelope(id)}));
      expect(host.querySelector('[data-test="vinyl"]')).toBeNull();
      expect(host.querySelector('.tv-spoken-art')).not.toBeNull();
      act(() => button('Seek forward').click());
    }
    expect(props.onSkipForward).toHaveBeenCalledTimes(3);
  });

  it('queue contains remote focus, preserves clear/remove action and restores focus on close', () => {
    const onClose = vi.fn(), onRemove = vi.fn(), onClear = vi.fn();
    const initial = document.createElement('button'); initial.textContent = 'Open queue'; document.body.append(initial); initial.focus();
    const props = { open:true, onClose, playQueue:[makeEnvelope('local-1')], queueIndex:0, hasActivePlayback:true,onRemove,onClear };
    mount(React.createElement(TVQueuePanel, props));
    const close = button('Close queue');
    expect(document.activeElement).toBe(close);
    const remove = button('Remove Fixture episode');
    event(close,'ArrowDown');
    expect(document.activeElement).toBe(remove);
    act(() => remove.click());
    expect(onRemove).toHaveBeenCalledExactlyOnceWith(0);
    event(remove,'ArrowDown');
    expect((document.activeElement as HTMLElement).textContent).toBe('Clear');
    act(() => (document.activeElement as HTMLButtonElement).click());
    expect(onClear).toHaveBeenCalledTimes(1);
    mount(React.createElement(TVQueuePanel, {...props, open:false}));
    expect(document.activeElement).toBe(initial);
    initial.remove();
  });
});
