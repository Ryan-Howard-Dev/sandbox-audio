// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {readFileSync} from 'node:fs';
import postcss from 'postcss';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import VinylHero from './components/VinylHero';
import {resolvePlaybackVisualKind} from './spokenWordPlayback';

beforeEach(()=>vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true));
afterEach(()=>vi.unstubAllGlobals());
const chro='data-vinyl-colour-cycle';
const style=(tint?:string)=>tint===undefined?{}:{'--vinyl-disc-tint':tint} as React.CSSProperties;

describe('record-only playback-driven colour surface',()=>{
 it.each(['home','compact','tv'] as const)('keeps the same %s record during spin, pause, resume; explicit classic remains static',async size=>{
  const host=document.createElement('div'),root=createRoot(host);
  const render=(playing:boolean,pausedSpin:boolean,tint?:string,art?:string)=>act(async()=>root.render(React.createElement(VinylHero,{
   title:'Silent synthetic record',showShades:!art,artworkUrl:art,size,playing,pausedSpin,discStyle:style(tint)
  })));
  try{
   await render(true,false,'#e23b4e');
   const disc=host.querySelector<HTMLElement>('.home-vinyl-disc')!,inner=host.querySelector<HTMLElement>('.vinyl-disc-inner')!;
   expect(disc.getAttribute(chro)).toBe('true');expect(inner.classList.contains('vinyl-spin')).toBe(true);
   expect(disc.style.getPropertyValue('--vinyl-disc-tint')).toBe('#e23b4e');
   await render(false,true,'#e23b4e');expect(inner.classList.contains('vinyl-spin-paused')).toBe(true);
   expect(disc.getAttribute(chro)).toBe('true');expect(host.querySelector('.vinyl-disc-inner')).toBe(inner);
   await render(true,false,'#2faf72');expect(inner.classList.contains('vinyl-spin')).toBe(true);expect(disc.style.getPropertyValue('--vinyl-disc-tint')).toBe('#2faf72');
   await render(true,false,undefined);expect(disc.hasAttribute(chro)).toBe(false);expect(inner.classList.contains('vinyl-spin')).toBe(true);
   await render(false,false,'#2faf72');expect(inner.classList.contains('vinyl-spin')).toBe(false);expect(inner.classList.contains('vinyl-spin-paused')).toBe(false);
  }finally{await act(async()=>root.unmount());}
 });
 it('actual CSS has distinct colour keyframes on outer grooves, same timeline on pause, only running spin advances, motion preference suppresses it',()=>{
  const css=postcss.parse(readFileSync('src/components/VinylHeroMotion.css','utf8'));
  const selector='.home-vinyl-disc[data-vinyl-colour-cycle="true"] .vinyl-disc-inner:is(.vinyl-spin, .vinyl-spin-paused)::after';
  let shared:Record<string,string>|undefined,playing:string|undefined,reduced:Record<string,string>|undefined;
  const colors=new Map<string,string>();
  css.walkRules(rule=>{
   if(rule.selector===selector){
    const d:Record<string,string>={};rule.walkDecls(x=>{d[x.prop]=x.value+(x.important?' !important':'');});
    if(rule.parent?.type==='atrule'&&rule.parent.name==='supports')shared=d;
    if(rule.parent?.type==='atrule'&&rule.parent.name==='media'&&rule.parent.params.includes('prefers-reduced-motion: reduce'))reduced=d;
   }
   if(rule.selector==='.home-vinyl-disc[data-vinyl-colour-cycle="true"] .vinyl-disc-inner.vinyl-spin::after')rule.walkDecls('animation-play-state',x=>{playing=x.value;});
   if(rule.parent?.type==='atrule'&&rule.parent.name==='keyframes'&&rule.parent.params==='vinyl-surface-colour-cycle')rule.walkDecls('color',x=>{colors.set(rule.selector,x.value);});
  });
  expect(shared?.animation).toBe('vinyl-surface-colour-cycle 18s ease-in-out infinite');
  expect(shared?.['animation-play-state']).toBe('paused');expect(playing).toBe('running');
  expect(shared?.background).toContain('transparent 60%');expect(shared?.['pointer-events']).toBe('none');
  expect(colors.size).toBe(3);expect(new Set(colors.values()).size).toBe(3);expect(colors.get('0%, 100%')).toBe('var(--vinyl-disc-tint)');
  expect(reduced?.animation).toBe('none !important');expect(reduced?.display).toBe('none');
 });
 it('spoken visual identity remains excluded by each actual VinylHero route; no change to those branches',()=>{
  expect(resolvePlaybackVisualKind({envelopeId:'podcast:feed:episode'})).toBe('podcast');
  expect(resolvePlaybackVisualKind({envelopeId:'audiobook:fixture-book'})).toBe('audiobook');
  const home=readFileSync('src/components/HomeHeroPlayer.tsx','utf8'), tv=readFileSync('src/stations/TVPlaybackView.tsx','utf8'), widget=readFileSync('src/stations/VinylWidgetView.tsx','utf8');
  expect(home).toContain('{!musicVisual ? (');expect(home).toContain('<SpokenWordArtwork');expect(home).toContain('<VinylHero');
  expect(tv).toContain('const musicVisual = visualKind === \'music\'');expect(tv).toContain('<SpokenWordArtwork');expect(tv).toContain('<VinylHero');
  expect(widget).toContain("{visualKind === 'music' ? (");expect(widget).toContain('<SpokenWordArtwork');
 });
});
