// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import postcss from 'postcss';
import VinylHero from './components/VinylHero';
import {
  DEFAULT_VINYL_DISC_COLOR, VINYL_DISC_COLOR_KEY, VINYL_DISC_COLORS,
  VINYL_VISUAL_PRESETS, loadVinylDiscColor, saveVinylDiscColor, saveVinylVisualSettings,
  useVinylVisualStyle,
} from './vinylVisualSettings';
import { DATA_PERSISTENCE_KEY } from './prefsStorage';
import { loadVinylDisplayMode, saveVinylDisplayMode } from './vinylDisplaySettings';

let reduced = false;
const listeners = new Set<EventListenerOrEventListenerObject>();
const reduceQuery = '(prefers-reduced-motion: reduce)';
function setReducedMotion(next: boolean) {
  reduced = next;
  const event = { matches: next, media: reduceQuery } as unknown as Event;
  for (const listener of listeners) {
    if (typeof listener === 'function') listener(event);
    else listener.handleEvent(event);
  }
}
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  reduced = false;
  listeners.clear();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() { return query === reduceQuery && reduced; },
    media: query,
    addEventListener: (_: string, listener: EventListenerOrEventListenerObject) => {
      if (query === reduceQuery) listeners.add(listener);
    },
    removeEventListener: (_: string, listener: EventListenerOrEventListenerObject) => listeners.delete(listener),
    addListener: (listener: EventListenerOrEventListenerObject) => {
      if (query === reduceQuery) listeners.add(listener);
    },
    removeListener: (listener: EventListenerOrEventListenerObject) => listeners.delete(listener),
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('actual vinyl colour preferences', () => {
  it.each(VINYL_DISC_COLORS)('round trips offered $label without changing storage', ({ value }) => {
    saveVinylDiscColor(value);
    expect(localStorage.getItem(VINYL_DISC_COLOR_KEY)).toBe(value);
    expect(loadVinylDiscColor()).toBe(value);
    expect(localStorage.getItem(VINYL_DISC_COLOR_KEY)).toBe(value);
  });
  it('preserves explicitly chosen custom safe hex; invalid data and obsolete legacy colours fall back', () => {
    saveVinylDiscColor('#123abc');
    expect(loadVinylDiscColor()).toBe('#123abc');
    saveVinylDiscColor('url(bad)');
    expect(loadVinylDiscColor()).toBe(DEFAULT_VINYL_DISC_COLOR);
    localStorage.setItem(VINYL_DISC_COLOR_KEY, '#8b5cf6');
    expect(loadVinylDiscColor()).toBe(DEFAULT_VINYL_DISC_COLOR);
    localStorage.setItem(VINYL_DISC_COLOR_KEY, '#d846a8');
    expect(loadVinylDiscColor()).toBe(DEFAULT_VINYL_DISC_COLOR);
  });
  it.each(VINYL_DISC_COLORS)('honours session-only storage for offered $label', ({ value }) => {
    localStorage.setItem(DATA_PERSISTENCE_KEY, 'false');
    saveVinylDiscColor(value);
    expect(localStorage.getItem(VINYL_DISC_COLOR_KEY)).toBeNull();
    expect(sessionStorage.getItem(VINYL_DISC_COLOR_KEY)).toBe(value);
    expect(loadVinylDiscColor()).toBe(value);
    expect(sessionStorage.getItem(VINYL_DISC_COLOR_KEY)).toBe(value);
  });
  it.each(['manual','follow-genre','follow-art'] as const)('preserves $0 display setting', (mode) => {
    saveVinylDisplayMode(mode);
    expect(loadVinylDisplayMode()).toBe(mode);
  });
});

describe('actual VinylHero mounted playback-driven state (silent DOM, not rendered frame timing)', () => {
  it.each(['home','compact','tv'] as const)('drives %s spin, pause, resume and idle from props', async (size) => {
    const container=document.createElement('div');
    const root=createRoot(container);
    const render=async(playing:boolean,pausedSpin:boolean)=>act(async()=>root.render(
      React.createElement(VinylHero,{title:"Original silent fixture",showShades:true,size,playing,pausedSpin,discStyle:{"--vinyl-disc-tint":"#e23b4e"} as React.CSSProperties})
    ));
    try {
      await render(false,false);
      const disc=container.querySelector<HTMLElement>('.home-vinyl-disc')!;
      const inner=container.querySelector<HTMLElement>('.vinyl-disc-inner')!;
      expect(disc.getAttribute('role')).toBe('img');
      expect(disc.getAttribute('aria-label')).toBeTruthy();
      expect(disc.style.getPropertyValue('--vinyl-disc-tint')).toBe('#e23b4e');
      expect(inner.classList.contains('vinyl-spin')).toBe(false);
      expect(inner.classList.contains('vinyl-spin-paused')).toBe(false);
      await render(true,false);
      expect(disc.classList.contains('is-playing')).toBe(true);
      expect(inner.classList.contains('vinyl-spin')).toBe(true);
      await render(false,true);
      expect(disc.classList.contains('is-playing')).toBe(false);
      expect(inner.classList.contains('vinyl-spin')).toBe(false);
      expect(inner.classList.contains('vinyl-spin-paused')).toBe(true);
      expect(container.querySelector('.vinyl-disc-inner')).toBe(inner);
      await render(true,false);
      expect(inner.classList.contains('vinyl-spin')).toBe(true);
      expect(container.querySelector('.vinyl-disc-inner')).toBe(inner);
      await render(false,false);
      expect(inner.classList.contains('vinyl-spin')).toBe(false);
      expect(inner.classList.contains('vinyl-spin-paused')).toBe(false);
    } finally {
      await act(async()=>root.unmount());
    }
  });
  it('matches pause duration and suppresses record rotation for all sizes under OS reduced-motion', () => {
    // Resolve physical source rather than Vite's asset-URL transformation.
    const path=resolve(process.cwd(),'src/components/VinylHeroMotion.css');
    expect(existsSync(path)).toBe(true);
    const ast=postcss.parse(readFileSync(path,'utf8'));
    let duration:string|undefined; let reducedRotation:string|undefined;
    ast.walkRules(rule=>{
      if(rule.selector.includes('.vinyl-disc-inner')&&rule.selector.includes('.vinyl-spin')&&rule.selector.includes('.vinyl-spin-paused')){
        rule.walkDecls('animation-duration', d=>{duration=d.value});
        if(rule.parent?.type==='atrule' && rule.parent.params.includes('prefers-reduced-motion: reduce')){
          rule.walkDecls('animation', d=>{if(d.important) reducedRotation=d.value;});
        }
      }
    });
    expect(duration).toBe('3.6s');
    expect(reducedRotation).toBe('none');
  });
});

describe('actual vinyl settings hook responds to stored choice and live motion preference', () => {
  it('updates rendered tint without remount', async () => {
    const container=document.createElement('div'); const root=createRoot(container);
    let result!: ReturnType<typeof useVinylVisualStyle>;
    function Probe(){result=useVinylVisualStyle(null); return React.createElement(VinylHero,{title:"Silent fixture",showShades:true,playing:true,discStyle:result.cssVars as React.CSSProperties});}
    try {
      saveVinylVisualSettings(VINYL_VISUAL_PRESETS.dmt);
      await act(async()=>root.render(React.createElement(Probe)));
      expect(result.effective.animationSpeedMul).toBeGreaterThan(0);
      await act(async()=>saveVinylDiscColor('#e23b4e'));
      expect(result.cssVars['--vinyl-disc-tint']).toBe('#e23b4e');
      expect(container.querySelector<HTMLElement>('.home-vinyl-disc')!.style.getPropertyValue('--vinyl-disc-tint')).toBe('#e23b4e');
      await act(async()=>saveVinylDiscColor(''));
      expect(result.cssVars['--vinyl-disc-tint']).toBeUndefined();
    } finally {
      await act(async()=>root.unmount());
    }
  });
  it('caps effects on live system change without mutating chosen settings', async()=>{
    const container=document.createElement('div'); const root=createRoot(container);
    let result!: ReturnType<typeof useVinylVisualStyle>;
    function Probe(){result=useVinylVisualStyle(null);return null;}
    try{
      saveVinylVisualSettings(VINYL_VISUAL_PRESETS.dmt);
      await act(async()=>root.render(React.createElement(Probe)));
      expect(result.effective.animationSpeedMul).toBeGreaterThan(0);
      const saved=localStorage.getItem('sandbox_vinyl_visual_settings_v1');
      await act(async()=>setReducedMotion(true));
      expect(result.effective.animationSpeedMul).toBe(0);
      expect(result.effective.hueDrift).toBe(0);
      expect(result.effective.colorThrow).toBe(0);
      expect(result.effective.spinTrail).toBe(0);
      expect(localStorage.getItem('sandbox_vinyl_visual_settings_v1')).toBe(saved);
      await act(async()=>setReducedMotion(false));
      expect(result.effective.animationSpeedMul).toBeGreaterThan(0);
      expect(localStorage.getItem('sandbox_vinyl_visual_settings_v1')).toBe(saved);
    } finally {
      await act(async()=>root.unmount());
      expect(listeners.size).toBe(0);
    }
  });
});
