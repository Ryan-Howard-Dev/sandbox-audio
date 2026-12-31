/** @vitest-environment jsdom */
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import postcss from 'postcss';
import type {MediaEnvelope} from './sandboxLayer1';
const theme=vi.hoisted(()=>({value:'Light Canvas'}));
vi.mock('./i18n',()=>({useTranslation:()=>({t:(key:string)=>key})}));
vi.mock('./hooks/useTrackUniverseStyle',()=>({useTrackUniverseStyle:()=>({universeStyle:{},isArtDriven:false,isMonochrome:false})}));
vi.mock('./vinylVisualSettings',()=>({useVinylVisualStyle:()=>({cssVars:{'--fixture':'gold'},vinylClass:'fixture-music-style'})}));
vi.mock('./batterySaverSettings',()=>({loadBatterySaverEnabled:()=>false,subscribeBatterySaver:()=>()=>{}}));
vi.mock('./engineTheme',()=>({readThemeTone:()=>theme.value}));
vi.mock('./components/PlayerBarMoreMenu',()=>({default:()=>null}));
vi.mock('./components/LockerMoreMenu',()=>({default:()=>null}));
vi.mock('./hooks/useMobileShell',()=>({useMobileShell:()=>false}));
vi.mock('./mobile/MobileHomeVinylSettingsSheet',()=>({default:()=>null}));
vi.mock('./components/HomeIdleDiscovery',()=>({default:()=>null}));
vi.mock('./components/StemSlidersPanel',()=>({default:()=>null}));
import HomeView from './stations/HomeView';
import CollapsibleStationNav from './components/CollapsibleStationNav';
const css=readFileSync(process.cwd()+'/src/components/HomeHeroPlayerGlassPilot.css','utf8');
const index=readFileSync(process.cwd()+'/src/index.css','utf8');
const shared=readFileSync(process.cwd()+'/src/styles/openVinylShared.css','utf8');
const marker='/* Desktop Open Vinyl listening room — 82-path successor.';
const appended=css.slice(css.lastIndexOf('@supports selector(:has(*))',css.indexOf(marker)));
const scope='.shell-root.shell-root--desktop[data-open-vinyl]:not(.shell-root--mobile-nav):not(.shell-root--tv):not(.shell-root--car):has(> .shell-main--home > .home-view--active > .home-center-column.home-hero-glass-pilot[data-hero-glass-pilot="true"])';
const home=scope+' > .shell-main--home > .home-view--active';
const hero=home+' > .home-center-column.home-hero-glass-pilot[data-hero-glass-pilot="true"]';
const noop=()=>{};
const common={title:'Synthetic long title that can wrap without hiding essential controls',artist:'Synthetic author',album:'Synthetic book',albumArt:'',state:'Ready' as const,isPlaying:false,hasLoadedTrack:true,currentTimeSeconds:0,durationSeconds:30,onTogglePlay:noop,onPlayFeatured:noop,onRestart:noop,onSeek:noop,onSkipBack:noop,onSkipForward:noop};
const env=(id:string):MediaEnvelope=>({envelopeId:id,title:common.title,artist:common.artist,album:common.album,url:'http://127.0.0.1:1234/fixture/silence.wav',durationSeconds:30,provider:'stream-cache',transport:'element-src',sourceId:id});
let host:HTMLDivElement,main:HTMLElement,root:Root;
const mount=async(id:string,props={})=>{await act(async()=>root.render(React.createElement(HomeView,{...common,envelope:env(id),...props})));};
beforeEach(()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;theme.value='Light Canvas';localStorage.setItem('sandbox_hero_display','vinyl-shades');
 host=document.createElement('div');host.className='shell-root shell-root--desktop shell-root--tablet';host.dataset.openVinyl='day';
 main=document.createElement('main');main.className='shell-main shell-main--home';host.append(main);document.body.append(host);root=createRoot(main);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks();});
describe('actual desktop Home/hero scope',()=>{
 it.each([['music','qa-music'],['podcast','podcast:qa:ep'],['audiobook','audiobook:qa']])('targets actual %s Home DOM while preserving the media-specific source renderer',async(kind,id)=>{
  await mount(id);
  expect(host.matches(scope)).toBe(true);
  const actual=host.querySelector('.home-view--active > .home-center-column')!;
  expect(actual.getAttribute('data-playback-kind')).toBe(kind);
  expect(actual.querySelector(':scope > .home-hero-stage')).not.toBeNull();
  expect(actual.querySelector(':scope > .home-featured-meta .home-console-play')).not.toBeNull();
  if(kind==='music'){expect(actual.querySelector('.home-vinyl-disc.vinyl-disc')).not.toBeNull();expect(actual.querySelector('.home-hero-glass-tonearm')).not.toBeNull();}
  else {expect(actual.querySelector('.home-vinyl-disc,.home-hero-glass-tonearm')).toBeNull();expect(actual.querySelector('[data-testid="spoken-art-'+kind+'"] .spoken-art-placeholder svg')).not.toBeNull();}
 });
 it('excludes mobile/TV/car, idle, custom themes and non-Home stations',async()=>{
  await mount('qa-music');
  for(const klass of ['shell-root--mobile-nav','shell-root--tv','shell-root--car']){host.classList.add(klass);expect(host.matches(scope)).toBe(false);host.classList.remove(klass);}
  host.removeAttribute('data-open-vinyl');expect(host.matches(scope)).toBe(false);
  host.dataset.openVinyl='day';main.classList.remove('shell-main--home');expect(host.matches(scope)).toBe(false);main.classList.add('shell-main--home');
  await mount('qa-music',{hasLoadedTrack:false,state:'Idle'});expect(host.matches(scope)).toBe(false);
  theme.value='Crimson';await act(async()=>window.dispatchEvent(new Event('sandbox-theme-change')));expect(host.matches(scope)).toBe(false);
 });
 it('admits genuine Focus auto desktop without applying to mobile-only selectors',async()=>{
  theme.value='Focus';host.dataset.openVinyl='auto';await mount('qa-music');expect(host.matches(scope)).toBe(true);
  host.classList.remove('shell-root--desktop');host.classList.add('shell-root--mobile-nav');expect(host.matches(scope)).toBe(false);
 });
});
describe('desktop CSS cascade and bounded layout contract',()=>{
 it('reproduces exact observed overflow source and removes generated external duplicate pseudo',()=>{
  expect(index).toMatch(/\.home-view--hypnotic-lite::after\s*\{[^}]*inset:\s*-30%/s);
  expect(index).toMatch(/\.shell-root--music-universe \.home-view--track-glow::before,\s*\.shell-root--music-universe \.home-view--hypnotic-lite::after\s*\{[^}]*opacity:\s*0\s*!important;[^}]*visibility:\s*hidden/s);
  expect(Math.round(1221*.3)).toBe(366);expect(Math.round(680*.3)).toBe(204);
  expect(appended).toContain(':has(> .music-universe-backdrop)');expect(appended).toContain(':has(> .home-active-wash)');
  const ast=postcss.parse(appended);let suppressed=0;ast.walkRules(r=>{if(r.selector.includes('home-view--hypnotic-lite::after')&&r.selector.includes(':has(> .'))r.walkDecls('content',d=>{if(d.value==='none')suppressed++});});
  expect(suppressed).toBe(2);
 });
 it('all appended selectors explicitly gate desktop and actual Home; original mobile prefix intact',()=>{
  expect(css.indexOf(marker)).toBeGreaterThan(0);expect(css.slice(0,css.indexOf(marker))).toContain('Fullscreen Now Playing is a single reading room');
  const ast=postcss.parse(appended);let rules=0;ast.walkRules(r=>{rules++;expect(r.selector).toContain('.shell-root--desktop');expect(r.selector).toContain(':not(.shell-root--mobile-nav)');expect(r.selector).toContain(':not(.shell-root--tv)');expect(r.selector).toContain(':has(> .shell-main--home > .home-view--active');});expect(rules).toBeGreaterThanOrEqual(30);
 });
 it('unframes actual metadata/header/rail/bar, removes pseudo veils and defines scrollable coherent grid',()=>{
  const ast=postcss.parse(appended);
  const values=(selector:string,first=false)=>{const out:Record<string,string>={};ast.walkRules(r=>{if(r.selector===selector)r.walkDecls(d=>{if(!first||!(d.prop in out))out[d.prop]=d.value+(d.important?' !important':'')});});return out;};
  expect(values(scope,true)['background-color']).toBe('var(--ov-room-solid)');
  expect(values(scope,true)['background-image']).toBe('var(--ov-room-glass)');
  expect(values(scope+' .player-bar.player-bar--glass').background).toBe('transparent !important');
  expect(values(home)['overflow-y']).toBe('auto');expect(values(home)['overflow-x']).toBe('hidden');
  expect(values(home)['min-height']).toBe('0');
  expect(values(hero)['grid-template-columns']).toBe('minmax(0,1fr)'); // final narrow fallback
  expect(appended).toContain('grid-template-columns: minmax(0,1.12fr) minmax(0,.88fr)');
  expect(appended).toContain('grid-template-areas: "art details"');expect(appended).toContain('grid-template-areas: "art" "details"');
  expect(appended).toContain('.home-featured-meta::before');
  expect(appended).toContain('aspect-ratio: 1');
 });
 it('source model allocates both columns and record within available width; short/narrow desktop can scroll',()=>{
  const models=[[768,568],[900,600],[1024,550],[1280,800],[1920,1080],[844,390],[480,480]];
  for(const [w,h] of models){
   const room=w-68, pad=Math.max(12,Math.min(w*.025,32)),content=room-pad*2;
   const width=Math.min(content,1120),stacked=w<=900||content<=760;
   const gap=stacked?0:Math.max(20,Math.min(w*.04,56));
   const stage=stacked?width:(width-gap)*.56,meta=stacked?width:(width-gap)*.44;
   const disc=Math.min(Math.max(0,stage-104),Math.max(192,Math.min(.54*h,448)));
   expect(stage).toBeGreaterThan(0);expect(meta).toBeGreaterThan(0);expect(disc).toBeGreaterThan(0);
   expect(disc+104).toBeLessThanOrEqual(stage+.001);
   if(!stacked)expect(stage+meta+gap).toBeLessThanOrEqual(width+.001);
  }
 });
 it('two bounded ambient palettes preserve WCAG text/control/rail contrast at extreme black/white artwork',()=>{
  const palette=postcss.parse(shared); const token=(selector:string,key:string)=>{let value='';palette.walkRules(r=>{if(r.selector===selector)r.walkDecls(key,d=>{if(!value)value=d.value})});return value;};
  const rgb=(s:string)=>s.replace('#','').match(/../g)!.map(x=>Number.parseInt(x,16));
  const linear=(x:number)=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4};
  const lum=(a:number[])=>.2126*linear(a[0])+.7152*linear(a[1])+.0722*linear(a[2]);
  const contrast=(a:number[],b:number[])=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
  const blend=(a:number[],b:number[],alpha:number)=>a.map((x,i)=>x*(1-alpha)+b[i]*alpha);
  for(const [selector,alpha] of [['.shell-root[data-open-vinyl]',.06],['.shell-root[data-open-vinyl="auto"]',.04]] as const){
   const solid=rgb(token(selector,'--ov-room-solid'));
   const gradient=token(selector,'--ov-room-glass');
   const endpoints=[...gradient.matchAll(/rgb\((\d+)\s+(\d+)\s+(\d+)\s*\/\s*([.\d]+)\)/g)].map(m=>blend(solid,[+m[1],+m[2],+m[3]],+m[4]));
   expect(endpoints).toHaveLength(2);
   const bgs=endpoints.flatMap(a=>[[0,0,0],[255,255,255]].map(b=>blend(a,b,alpha)));
   for(const key of ['--ov-heading','--ov-secondary','--ov-control','--ov-action']){
    expect(Math.min(...bgs.map(b=>contrast(rgb(token(selector,key)),b)))).toBeGreaterThanOrEqual(4.5);
   }
   for(const key of ['--ov-focus','--ov-rail'])expect(Math.min(...bgs.map(b=>contrast(rgb(token(selector,key)),b)))).toBeGreaterThanOrEqual(3);
  }
  expect(appended).toContain('--desk-ambient-opacity: .06');expect(appended).toContain('--desk-ambient-opacity: .04');
 });
});

// Actual final86 browser showed alpha=.03 on the rail while metadata/header/bar were clear.
// Scope and declarations are checked against real mounted Home and navigation DOM.
describe('desktop active music rail has no background interpolation',()=>{
 const railScope=scope.replace('[data-hero-glass-pilot="true"])','[data-hero-glass-pilot="true"][data-playback-kind="music"])')+' .station-dock-zone .station-dock';
 it('matches only actual music-room station nav and preserves actions',async()=>{
  const wrap=document.createElement('div');host.prepend(wrap);const navRoot=createRoot(wrap),navigate=vi.fn(),toggle=vi.fn();
  const Icon=()=>React.createElement('svg');
  try {
   await act(async()=>navRoot.render(React.createElement(CollapsibleStationNav,{items:[{id:'home',label:'Home',icon:Icon},{id:'locker',label:'Locker',icon:Icon}],activeId:'home',onNavigate:navigate,open:false,onOpenChange:toggle,alwaysVisible:true})));
   const rail=wrap.querySelector('nav.station-dock')!;
   expect(rail.getAttribute('aria-label')).toBe('Stations');
   await mount('qa-music');expect(rail.matches(railScope)).toBe(true);
   const locker=rail.querySelector('button[aria-label="Locker"]') as HTMLButtonElement;expect(locker).not.toBeNull();
   await act(async()=>locker.click());expect(navigate).toHaveBeenCalledWith('locker');
   expect(rail.querySelector('button[aria-current="page"]')?.getAttribute('aria-label')).toBe('Home');
   for(const kind of ['podcast:qa:ep','audiobook:qa']){await mount(kind);expect(rail.matches(railScope)).toBe(false);}
   await mount('qa-music');for(const klass of ['shell-root--mobile-nav','shell-root--tv','shell-root--car']){host.classList.add(klass);expect(rail.matches(railScope)).toBe(false);host.classList.remove(klass);}
   host.removeAttribute('data-open-vinyl');expect(rail.matches(railScope)).toBe(false);host.dataset.openVinyl='day';
   await mount('qa-music',{hasLoadedTrack:false,state:'Idle'});expect(rail.matches(railScope)).toBe(false);
  }finally{await act(async()=>navRoot.unmount());wrap.remove();}
 });
 it('explicitly clears rail backing and excludes background from transitions without changing controls',()=>{
  const ast=postcss.parse(css),rules:Record<string,string>[]=[];ast.walkRules(r=>{if(r.selector===railScope){const d:Record<string,string>={};r.walkDecls(x=>{d[x.prop]=x.value+(x.important?' !important':'')});rules.push(d);}});
  expect(rules).toEqual([{'background':'transparent !important','transition-property':'transform, opacity, visibility, border-color, box-shadow'}]);
  expect(index).toMatch(/\.station-dock\s*\{[^}]*transition:[^}]*background 260ms ease/s);
  expect(index).toMatch(/\.station-dock-btn\s*\{[^}]*min-width:\s*2\.75rem;[^}]*min-height:\s*2\.75rem/s);
  expect(shared).toContain('outline: 3px solid var(--ov-focus)');expect(shared).toContain('background-color: var(--ov-hover)');
 });
});
