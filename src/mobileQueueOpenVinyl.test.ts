/** @vitest-environment jsdom */
import React, {act} from 'react';
import postcss from 'postcss';
import {readFileSync,existsSync} from 'node:fs';
import {createRoot,type Root} from 'react-dom/client';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import type {MediaEnvelope} from './sandboxLayer1';

vi.mock('./i18n',()=>({useTranslation:()=>({t:(key:string)=>key})}));
vi.mock('./hooks/useTrackUniverseStyle',()=>({useTrackUniverseStyle:()=>({universeStyle:{},isArtDriven:false,isMonochrome:false})}));
vi.mock('./vinylVisualSettings',()=>({useVinylVisualStyle:()=>({cssVars:{'--fixture-color':'gold'},vinylClass:'fixture-music-style'})}));
vi.mock('./batterySaverSettings',()=>({loadBatterySaverEnabled:()=>false,subscribeBatterySaver:()=>()=>{}}));
vi.mock('./engineTheme',()=>({readThemeTone:()=> 'Light Canvas'}));
vi.mock('./components/PlayerBarMoreMenu',()=>({default:()=>null}));
vi.mock('./components/LockerMoreMenu',()=>({default:({actions,open}: {actions:Array<{id:string;label:string}>;open:boolean})=>open?React.createElement('div',{},actions.map(a=>React.createElement('button',{'data-action':a.id,key:a.id},a.label))):null}));
vi.mock('./hooks/useMobileShell',()=>({useMobileShell:()=>false}));
vi.mock('./mobile/MobileHomeVinylSettingsSheet',()=>({default:({open}: {open:boolean})=>open?React.createElement('span',{'data-test':'vinyl-settings'}):null}));
vi.mock('./components/HomeIdleDiscovery',()=>({default:()=>null}));
vi.mock('./components/StemSlidersPanel',()=>({default:()=>null}));

import PlayerQueueSheet from './components/PlayerQueueSheet';
import MobileNowPlayingView, {type MobileNowPlayingViewProps} from './components/MobileNowPlayingView';
import {saveHeroDisplayMode} from './heroDisplaySettings';

class Bus extends EventTarget {
  static channels=new Set<Bus>();
  constructor(private readonly name:string){super();Bus.channels.add(this);}
  postMessage(data: unknown){for(const ch of Bus.channels)if(ch!==this&&ch.name===this.name)ch.dispatchEvent(new MessageEvent('message',{data}));}
  close(){Bus.channels.delete(this);}
}
const cover='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" fill="navy"/></svg>';
const tracks=['podcast:feed:episode','audiobook:local-1','audiobook-catalog:librivox:1:2'];
const env=(envelopeId:string,artworkUrl?:string):MediaEnvelope=>({envelopeId,title:'Fixture chapter',artist:'Fixture voice',album:'Fixture book',url:'https://example.invalid/silence.wav',durationSeconds:120,provider:'https',transport:'element-src',sourceId:'fixture',artworkUrl});
const noop=()=>{};
const common={title:'Fixture chapter',artist:'Fixture voice',album:'Fixture book',state:'Playing' as const,isPlaying:true,hasLoadedTrack:true,trueIdle:false,currentTimeSeconds:15,durationSeconds:120,onTogglePlay:noop,onPlayFeatured:noop,onRestart:noop,onSeek:noop,onSkipBack:noop,onSkipForward:noop};
const mobileCommon={open:true,onClose:noop,profileName:'Test',onOpenProfile:noop,title:common.title,artist:common.artist,album:common.album,currentTimeSeconds:15,durationSeconds:120,isPlaying:true,shuffleOn:false,repeatMode:'none',onShuffleToggle:noop,onRepeatCycle:noop,onSkipBack:noop,onSkipForward:noop,onTogglePlay:noop,onSeek:noop,onOpenLyrics:noop,onOpenCast:noop,castState:{isActive:false},playingFromLabel:'Fixture',audioState:'Playing'} as unknown as Omit<MobileNowPlayingViewProps,'albumArt'|'envelope'>;
let host:HTMLDivElement, root:Root;
const mount=async (node:React.ReactNode)=>{await act(async()=>root.render(node));};
const vinyl=()=>host.querySelector('.vinyl-disc,.home-hero-glass-tonearm');
const assertSpoken=(kind:'podcast'|'audiobook'|'unknown',art?:string)=>{expect(vinyl()).toBeNull();const card=host.querySelector<HTMLElement>(`[data-testid=spoken-art-${kind}]`)!;expect(card).toBeTruthy();expect(card.querySelector('img')?.getAttribute('src')??'').toBe(art??'');expect(card.querySelector('.spoken-art-placeholder')!==null).toBe(!art);};
beforeEach(()=>{
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
  vi.stubGlobal('BroadcastChannel',Bus);
  localStorage.clear();
  host=document.createElement('div');host.className='shell-root shell-root--mobile-nav shell-root--now-playing-open shell-root--home-active-wash';host.dataset.openVinyl='day';document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();Bus.channels.clear();vi.unstubAllGlobals();});


const book=env('audiobook:local-current'), other=env('local:music-current'), chapter=env('audiobook:local-next');
book.title='Chapter One'; other.title='Music One'; chapter.title='Chapter Two';
const session={kind:'mix' as const,seedTitle:'Old music',seedArtist:'Old artist'};
const cb=()=>({play:vi.fn(),back:vi.fn(),next:vi.fn(),jump:vi.fn(),remove:vi.fn(),reorder:vi.fn(),track:vi.fn(),artist:vi.fn(),save:vi.fn(),external:vi.fn()});
type Cbs=ReturnType<typeof cb>;
const queueProps=(active:MediaEnvelope, c:Cbs, extra:Partial<MobileNowPlayingViewProps>={})=>({...mobileCommon,envelope:active,title:active.title,artist:active.artist,albumArt:'',showMobileShell:true,queueSheet:{playQueue:[other,book,chapter],queueIndex:0,onPlayQueueIndex:c.jump,onRemoveFromQueue:c.remove,onReorderQueue:c.reorder},onTogglePlay:c.play,onSkipBack:c.back,onSkipForward:c.next,onOpenQueue:c.external,mixRadioEnabled:true,onTrackRadio:c.track,onArtistMix:c.artist,mixRadioSession:session,saveMixRadioEnabled:true,onSaveMixRadioToPlaylist:c.save,...extra} as MobileNowPlayingViewProps);
const q=()=>host.querySelector<HTMLElement>('.player-queue-sheet')!;
const affordance=()=>host.querySelector<HTMLButtonElement>('[data-testid=mobile-up-next-affordance]')!;
const openQueue=async()=>{await act(async()=>affordance().click());expect(q().classList.contains('player-queue-sheet--open')).toBe(true);expect(q().getAttribute('aria-hidden')).toBe('false');};
const btn=(selector:string)=>q().querySelector<HTMLButtonElement>(selector)!;
const named=(text:string)=>Array.from(q().querySelectorAll('button')).find(b=>b.textContent?.includes(text));
const assertSpeech=()=>{expect(q().textContent).not.toContain('player.menu.trackRadio');expect(q().textContent).not.toContain('player.menu.artistMix');expect(q().textContent).not.toContain('player.queueSheet.save');expect(q().textContent).not.toContain('player.queueSheet.sourceArtistMix');};
function point(el:Element,event:string,x:number,y:number){
 const e=new MouseEvent(event,{bubbles:true,cancelable:true,clientX:x,clientY:y,button:0});
 Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:'touch'},isPrimary:{value:true}});el.dispatchEvent(e);
}
function drag(el:Element,type:string,dataTransfer:object){const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperty(e,'dataTransfer',{value:dataTransfer});el.dispatchEvent(e);}
describe('actual mounted embedded mobile queue (no queue/chip mocks)',()=>{
 it('canonical audiobook wins over stale music hint and exposes chapter queue not Artist Mix, Track Radio or save-mix',async()=>{
  const c=cb();await mount(React.createElement(MobileNowPlayingView,queueProps(book,c,{mediaKind:'music'})));await openQueue();
  expect(q().querySelector('.player-queue-row--current')?.textContent).toContain('Chapter One');
  expect(q().querySelectorAll('.player-queue-row')).toHaveLength(3);expect(vinyl()).toBeNull();assertSpeech();
  await act(async()=>{btn('.player-queue-bar-btn--play').click();btn('.player-queue-row-main').click();btn('.player-queue-row-remove').click();});
  expect(c.play).toHaveBeenCalledOnce();expect(c.jump).toHaveBeenCalledExactlyOnceWith(0);expect(c.remove).toHaveBeenCalledExactlyOnceWith(0);
 });
 it('opaque remote book authority is carried through, even with stale music queue index',async()=>{
  const c=cb();await mount(React.createElement(MobileNowPlayingView,queueProps(env('remote:opaque-book'),c,{mediaKind:'audiobook'})));await openQueue();
  expect(q().querySelector('.player-queue-row--current')).toBeNull();assertSpeech();
 });
 it('live music-to-book change while same queue is open withdraws mix actions; music remains intact on return',async()=>{
  const c=cb();await mount(React.createElement(MobileNowPlayingView,queueProps(other,c)));await openQueue();
  expect(vinyl()).not.toBeNull();expect(named('player.menu.trackRadio')).toBeTruthy();expect(named('player.menu.artistMix')).toBeTruthy();
  await act(async()=>{named('player.menu.trackRadio')!.click();named('player.menu.artistMix')!.click();named('player.queueSheet.save')!.click();});
  expect(c.track).toHaveBeenCalledOnce();expect(c.artist).toHaveBeenCalledOnce();expect(c.save).toHaveBeenCalledOnce();
  await mount(React.createElement(MobileNowPlayingView,queueProps(chapter,c)));expect(q().classList.contains('player-queue-sheet--open')).toBe(true);assertSpeech();expect(q().querySelector('.player-queue-row--current')?.textContent).toContain('Chapter Two');
  await mount(React.createElement(MobileNowPlayingView,queueProps(other,c)));expect(named('player.menu.trackRadio')).toBeTruthy();
 });
 it('podcast keeps existing external queue, never mounts embedded queue',async()=>{
  const c=cb();await mount(React.createElement(MobileNowPlayingView,queueProps(env('podcast:feed:ep'),c)));expect(q()).toBeNull();
  await act(async()=>affordance().click());expect(c.external).toHaveBeenCalledOnce();
 });
 it('actual queue tap/drag/reorder/keyboard close and dedicated swipe remain functional',async()=>{
  const c=cb();await mount(React.createElement(MobileNowPlayingView,queueProps(other,c)));await openQueue();
  const rows=Array.from(q().querySelectorAll<HTMLElement>('.player-queue-row'));let payload='';const dt={effectAllowed:'',setData:(_k:string,v:string)=>{payload=v;},getData:()=>payload};
  await act(async()=>{drag(rows[0],'dragstart',dt);drag(rows[2],'dragover',dt);drag(rows[2],'drop',dt);});
  expect(c.reorder).toHaveBeenCalledExactlyOnceWith(0,2);
  const close=btn('[aria-label="player.queueSheet.close"]');close.focus();expect(document.activeElement).toBe(close);
  await act(async()=>close.click());expect(q().classList.contains('player-queue-sheet--open')).toBe(false);await openQueue();
  const handle=q().querySelector('[data-testid=player-queue-drag-handle]')!;
  await act(async()=>{point(handle,'pointerdown',20,50);point(handle,'pointermove',22,120);point(handle,'pointerup',22,125);});
  expect(q().classList.contains('player-queue-sheet--open')).toBe(false);
 });
 it('unknown live identity is not inferred from stale queue index',async()=>{
  const c=cb();await mount(React.createElement(PlayerQueueSheet,{open:true,onClose:()=>{},playQueue:[other,book],queueIndex:0,activeEnvelope:null,title:'Unknown',artist:'',albumArt:'',isPlaying:false,onTogglePlay:c.play,onSkipBack:c.back,onSkipForward:c.next,mixRadioEnabled:true,onTrackRadio:c.track,onArtistMix:c.artist,onSaveQueue:c.save,onAddToPlaylist:c.jump}));
  assertSpeech();expect(named('player.menu.addToPlaylist')).toBeTruthy();await act(async()=>named('player.menu.addToPlaylist')!.click());expect(c.jump).toHaveBeenCalledOnce();
 });
});
const scope='.shell-root[data-open-vinyl] .mobile-now-playing--unified > .player-queue-sheet.player-queue-sheet--open';
const cssFile='src/components/PlayerQueueSheetOpenVinyl.css';
const rgb=(h:string)=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
const mix=(a:number[],b:number[],f:number)=>a.map((v,i)=>v*f+b[i]*(1-f));
const lum=(c:number[])=>c.reduce((sum,v,i)=>sum+[.2126,.7152,.0722][i]*(v/255<=.04045?v/255/12.92:((v/255+.055)/1.055)**2.4),0);
const contrast=(a:number[],b:number[])=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);};
const decls=(root:postcss.Root,selector:string)=>{const out:Record<string,string>={};root.walkRules(rule=>{if(rule.selector.trim()===selector&&rule.parent?.type==='root')rule.walkDecls(d=>{out[d.prop]=d.value;});});return out;};
function sharedTokens(dark:boolean){
 const src=postcss.parse(readFileSync('src/styles/openVinylShared.css','utf8'));const vals=decls(src,'.shell-root[data-open-vinyl]');
 if(dark)src.walkRules(rule=>{if(rule.selector.trim()==='.shell-root[data-open-vinyl="auto"]'&&rule.parent?.type==='atrule'&&rule.parent.params==='(prefers-color-scheme: dark)')rule.walkDecls(d=>{vals[d.prop]=d.value;});});
 return vals;
}
describe('source-only queue palette and visible focus acceptance',()=>{
 it('active queue uses one mineral backing rather than opaque legacy Focus near-black and meets contrast thresholds',()=>{
  const legacy=decls(postcss.parse(readFileSync('src/index.css','utf8')),'.player-queue-sheet');
  expect(legacy.background).toBe('color-mix(in srgb, var(--bg-void) 94%, #2a1810 6%)');
  const css=existsSync(cssFile)?postcss.parse(readFileSync(cssFile,'utf8')):postcss.parse('');
  const actual=decls(css,scope);
  const baseBg=mix(rgb('#07080c'),rgb('#2a1810'),.94);
  const model:number[][]=[];
  for(const dark of [false,true]){
   const tokens=sharedTokens(dark),solid=rgb(tokens['--ov-room-solid']);
   const gradient=[...tokens['--ov-room-glass'].matchAll(/rgb\((\d+) (\d+) (\d+) \/ ([.\d]+)\)/g)];
   expect(gradient).toHaveLength(2);
   const mineral=actual['background-color']==='var(--ov-room-solid)'&&actual['background-image']==='var(--ov-room-glass)';
   const surfaces=mineral?[solid,...gradient.map(m=>mix([+m[1],+m[2],+m[3]],solid,+m[4]))]:[baseBg];
   // Include two stacked highlight layers (current row plus hovered control).
   const localHighlight=actual['--queue-highlight']?.match(/color-mix\(in srgb,var\(--ov-control\) (\d+)%,transparent\)/);
   const legacyHover=tokens['--ov-hover'].match(/rgb\((\d+) (\d+) (\d+) \/ ([.\d]+)\)/)!;
   const h=localHighlight?rgb(tokens['--ov-control']):[+legacyHover[1],+legacyHover[2],+legacyHover[3]];
   const f=localHighlight?+localHighlight[1]/100:+legacyHover[4];
   const one=surfaces.map(s=>mix(h,s,f));const all=[...surfaces,...one,...one.map(s=>mix(h,s,f))];
   model.push(['--ov-heading','--ov-secondary','--ov-action','--ov-control','--ov-focus'].map(k=>Math.min(...all.map(b=>contrast(rgb(tokens[k]),b)))));
  }
  console.log('queue source contrast day/night heading/secondary/action/control/focus',model);
  expect.soft(actual['--text']).toBe('var(--ov-heading)');expect.soft(actual['--text-mid']).toBe('var(--ov-secondary)');
  expect.soft(decls(css,scope+' .player-queue-row--current').background).toBe('var(--queue-highlight)');
  expect.soft(decls(css,scope+' :is(.player-queue-bar-btn,.player-queue-row-remove,.player-queue-save,.player-chip):hover:not(:disabled)').background).toBe('var(--queue-highlight)');
  for(const m of model){expect.soft(Math.min(...m.slice(0,4))).toBeGreaterThanOrEqual(4.5);expect.soft(m[4]).toBeGreaterThanOrEqual(3);}
 });
 it('active scoped stylesheet restores visible focus without changing queue drag/scroll structure',()=>{
  const css=existsSync(cssFile)?postcss.parse(readFileSync(cssFile,'utf8')):postcss.parse('');
  const actual=decls(css,scope+' :is(button,[tabindex="0"]):focus-visible');
  expect(actual.outline).toBe('3px solid var(--ov-focus)');expect(actual['outline-offset']).toBe('-3px');
  expect(decls(css,scope+' :is(.player-queue-save,.player-chip)').background).toBe('transparent');
  expect(readFileSync('src/components/PlayerQueueSheet.tsx','utf8')).toContain("import './PlayerQueueSheetOpenVinyl.css'");
 });
});
