// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach,beforeEach,describe,it,expect,vi} from 'vitest';
import postcss from 'postcss';
import {readFileSync} from 'node:fs';
import VinylHero from './components/VinylHero';
import {DEFAULT_VINYL_DISC_COLOR,VINYL_DISC_COLORS,loadVinylDiscColor,saveVinylDiscColor} from './vinylVisualSettings';
import {resolvePlaybackVisualKind} from './spokenWordPlayback';
beforeEach(()=>{localStorage.clear();sessionStorage.clear();vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);});
afterEach(()=>vi.unstubAllGlobals());
describe('actual shared classic record and physically anchored arm',()=>{
 it.each(['home','compact','tv'] as const)('keeps %s disc-local SVG stationary through active and paused spin',async size=>{
  const host=document.createElement('div'),root=createRoot(host);
  try {
   const render=(playing:boolean,pausedSpin=false)=>act(async()=>root.render(React.createElement(VinylHero,{title:'Sandbox Audio',size,playing,pausedSpin,showShades:true,discStyle:{'--vinyl-disc-tint':DEFAULT_VINYL_DISC_COLOR} as React.CSSProperties})));
   await render(false);
   const disc=host.querySelector('.open-vinyl-record')!,arm=disc.querySelector('svg.vinyl-record-tonearm')!,inner=disc.querySelector('.vinyl-disc-inner')!;
   expect(arm.parentElement).toBe(disc);expect(inner.contains(arm)).toBe(false);expect(arm.getAttribute('viewBox')).toBe('0 0 100 100');
   expect(arm.getAttribute('aria-hidden')).toBe('true');expect(arm.querySelector('circle')?.getAttribute('cx')).toBe('95');
   expect(arm.querySelector('path.vinyl-record-tonearm-metal')?.getAttribute('d')).toBe('M95 12 L88 48 L74 72');
   expect(host.querySelector('.vinyl-record-surface')?.getAttribute('style')).toBeNull();
   expect(host.querySelector('.vinyl-disc-label--record .vinyl-record-label')).not.toBeNull();
   await render(true);expect(inner.classList.contains('vinyl-spin')).toBe(true);expect(disc.getAttribute('data-vinyl-colour-cycle')).toBe('true');
   await render(false,true);expect(inner.classList.contains('vinyl-spin-paused')).toBe(true);expect(disc.querySelector('svg')).toBe(arm);
  }finally{await act(async()=>root.unmount());}
 });
 it('uses restrained teal as the absent/invalid setting without deleting explicit orange or classic',()=>{
  expect(loadVinylDiscColor()).toBe('#2bb7c4');expect(DEFAULT_VINYL_DISC_COLOR).toBe('#2bb7c4');
  const orange=VINYL_DISC_COLORS.find(c=>c.id==='sandbox')!.value;expect(orange).not.toBe(DEFAULT_VINYL_DISC_COLOR);
  saveVinylDiscColor(orange);expect(loadVinylDiscColor()).toBe(orange);
  saveVinylDiscColor('');expect(loadVinylDiscColor()).toBe('');
 });
 it('scopes all legacy room-sized tonearm rules away from the shared record',()=>{
  const css=readFileSync('src/components/HomeHeroPlayerGlassPilot.css','utf8');
  let old=0;postcss.parse(css).walkRules(r=>{if(r.selector.includes('.home-hero-glass-tonearm')){old++;expect(r.selector).toContain(':not(.vinyl-record-tonearm)');}});
  expect(old).toBeGreaterThan(0);
  const home=readFileSync('src/components/HomeHeroPlayer.tsx','utf8');
  expect(home).not.toContain('<span className="home-hero-glass-tonearm"');
  expect(home).toContain('{!musicVisual ? (');expect(home).toContain('<SpokenWordArtwork');
  expect(resolvePlaybackVisualKind({envelopeId:'podcast:feed:episode'})).toBe('podcast');
  expect(resolvePlaybackVisualKind({envelopeId:'audiobook:book'})).toBe('audiobook');
 });
 it('has the responsive square, non-glowing rim and pointer-transparent arm contract with visual contrast',()=>{
  const css=postcss.parse(readFileSync('src/components/VinylHeroMotion.css','utf8'));
  const decl=(sel:string)=>{const d:Record<string,string>={};css.walkRules(r=>{if(r.selector===sel)r.walkDecls(x=>{d[x.prop]=x.value;});});return d;};
  const record='.home-vinyl-disc.vinyl-disc.open-vinyl-record';
  expect(decl(record).overflow).toBe('visible');expect(decl(record)['border-color']).toBe('#9eafad');
  expect(decl(record+':not(.vinyl-psyche-active)')['box-shadow']).not.toContain('accent');
  const arm=decl(record+' .vinyl-record-tonearm');expect(arm.inset).toBe('0');expect(arm.width).toBe('100%');expect(arm.height).toBe('100%');expect(arm['pointer-events']).toBe('none');
  const idle=decl('.shell-root:not(.shell-root--mobile-nav) .home-view--idle '+record);expect(idle.width).toBe(idle.height);expect(idle.width).toContain('22rem');
  const lum=(hex:string)=>{const q=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*q[0]+.7152*q[1]+.0722*q[2];};
  const contrast=(a:string,b:string)=>{const q=[lum(a),lum(b)].sort((x,y)=>y-x);return (q[0]+.05)/(q[1]+.05)};
  expect(contrast('#9eafad','#101b1d')).toBeGreaterThan(3);
  expect(contrast('#d6e1d9','#101b1d')).toBeGreaterThan(3);
  expect(contrast('#24393a','#d9cdb0')).toBeGreaterThan(4.5);
 });
});
