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

const direct=(active:MediaEnvelope|null,c:Cbs,extra:Partial<React.ComponentProps<typeof PlayerQueueSheet>>={})=>React.createElement(PlayerQueueSheet,{open:true,onClose:c.external,playQueue:[other,book,chapter],queueIndex:0,activeEnvelope:active,title:active?.title??'Held',artist:active?.artist??'',albumArt:'',isPlaying:false,onTogglePlay:c.play,onSkipBack:c.back,onSkipForward:c.next,onPlayQueueIndex:c.jump,onRemove:c.remove,onReorder:c.reorder,mixRadioSession:session,mixRadioEnabled:true,onTrackRadio:c.track,onArtistMix:c.artist,onSaveQueue:c.save,onAddToPlaylist:c.jump,...extra});
const click=async (e:HTMLElement)=>{expect(e).toBeTruthy();await act(async()=>e.click());};
const noRadio=()=>{expect.soft(named('player.menu.trackRadio')).toBeUndefined();expect.soft(named('player.menu.artistMix')).toBeUndefined();expect.soft(named('player.queueSheet.save')).toBeUndefined();};
function contact(el:Element,kind:string,id:number,x:number,y:number,primary=true){
 const e=new MouseEvent(kind,{bubbles:true,cancelable:true,clientX:x,clientY:y,button:0});
 Object.defineProperties(e,{pointerId:{value:id},pointerType:{value:'touch'},isPrimary:{value:primary}});el.dispatchEvent(e);
 return e;
}
describe('independent actual mobile embedded queue replay',()=>{
 it('held display with null envelope and authoritative book kind suppresses stale mix; unknown null also suppresses it',async()=>{
  const c=cb();await mount(React.createElement(MobileNowPlayingView,queueProps(book,c,{envelope:null,mediaKind:'audiobook',title:'Held book',playingFromLabel:'Held source'})));await openQueue();
  expect.soft(q().dataset.playbackKind).toBe('audiobook');noRadio();expect(q().querySelector('.player-queue-source-name')?.textContent).toBe('Held source');
  await click(btn('.player-queue-bar-btn--play'));expect(c.play).toHaveBeenCalledOnce();
  await mount(React.createElement(MobileNowPlayingView,queueProps(other,c,{envelope:null,mediaKind:'unknown',title:'Unreported'})));
  expect.soft(q().dataset.playbackKind).toBe('unknown');noRadio();expect(c.track).not.toHaveBeenCalled();expect(c.artist).not.toHaveBeenCalled();expect(c.save).not.toHaveBeenCalled();
 });
 it('direct canonical podcast beats stale music hint; general playlist action and absolute row controls remain',async()=>{
  const c=cb(),pod=env('podcast:feed:ep'),add=vi.fn();pod.title='Active podcast';
  await mount(direct(pod,c,{mediaKind:'music',playQueue:[other,pod,chapter],playingFromLabel:'Podcast library',onAddToPlaylist:add}));
  expect.soft(q().dataset.playbackKind).toBe('podcast');noRadio();expect(q().querySelector('.player-queue-row--current')?.textContent).toContain('Active podcast');
  expect(q().querySelector('.player-queue-source-name')?.textContent).toBe('Podcast library');
  await click(named('player.menu.addToPlaylist')!);await click(q().querySelectorAll<HTMLButtonElement>('.player-queue-row-main')[2]);await click(q().querySelectorAll<HTMLButtonElement>('.player-queue-row-remove')[1]);
  expect(add).toHaveBeenCalledOnce();expect(c.jump).toHaveBeenCalledExactlyOnceWith(2);expect(c.remove).toHaveBeenCalledExactlyOnceWith(1);
  await click(btn('[aria-label="player.skipBack"]'));await click(btn('[aria-label="player.skipForward"]'));expect(c.back).toHaveBeenCalledOnce();expect(c.next).toHaveBeenCalledOnce();
 });
 it('genuine music obeys disabled Save and radio flag; general playlist not affected',async()=>{
  const c=cb();await mount(direct(other,c,{mediaKind:'music',saveDisabled:true,mixRadioEnabled:false}));
  expect.soft(q().dataset.playbackKind).toBe('music');expect(named('player.queueSheet.save')?.disabled).toBe(true);expect(named('player.menu.trackRadio')).toBeUndefined();
  await click(named('player.queueSheet.save')!);expect(c.save).not.toHaveBeenCalled();await click(named('player.menu.addToPlaylist')!);expect(c.jump).toHaveBeenCalledOnce();
  await mount(direct(other,c,{mediaKind:'music',saveDisabled:false,mixRadioEnabled:true}));await click(named('player.menu.trackRadio')!);await click(named('player.menu.artistMix')!);await click(named('player.queueSheet.save')!);
  expect(c.track).toHaveBeenCalledOnce();expect(c.artist).toHaveBeenCalledOnce();expect(c.save).toHaveBeenCalledOnce();
 });
 it('two-contact cancellation across queue row never dismisses; clean later swipe does and playback callbacks stay untouched',async()=>{
  const c=cb();await mount(React.createElement(MobileNowPlayingView,queueProps(book,c)));await openQueue();
  const handle=q().querySelector('[data-testid=player-queue-drag-handle]')!,row=q().querySelector('.player-queue-row-main')!;
  await act(async()=>{contact(handle,'pointerdown',1,20,40);contact(handle,'pointermove',1,21,65);const other=contact(row,'pointerdown',2,80,200,false);expect(other.defaultPrevented).toBe(false);contact(handle,'pointerup',1,21,130);contact(row,'pointerup',2,80,220,false);});
  expect(q().classList.contains('player-queue-sheet--open')).toBe(true);
  await act(async()=>{contact(handle,'pointerdown',3,20,40);contact(handle,'pointermove',3,21,120);contact(handle,'pointerup',3,21,130);});
  expect(q().classList.contains('player-queue-sheet--open')).toBe(false);expect(c.jump).not.toHaveBeenCalled();expect(c.play).not.toHaveBeenCalled();expect(c.external).not.toHaveBeenCalled();
 });
 it('palette selectors match actual opened embed only; closed, standalone and custom excluded; source focus and accessibility media rules exist',async()=>{
  const c=cb();await mount(React.createElement(MobileNowPlayingView,queueProps(other,c)));await openQueue();
  const scope='.shell-root[data-open-vinyl] .mobile-now-playing--unified > .player-queue-sheet.player-queue-sheet--open';
  expect(q().matches(scope)).toBe(true);const path='src/components/PlayerQueueSheetOpenVinyl.css';const css=existsSync(path)?postcss.parse(readFileSync(path,'utf8')):postcss.parse('');
  const rules:Record<string,Record<string,string>>={};css.walkRules(r=>{if(r.parent?.type==='root'){const d:Record<string,string>={};r.walkDecls(x=>{d[x.prop]=x.value});rules[r.selector]=d;}});
  expect.soft(rules[scope]?.['background-color']).toBe('var(--ov-room-solid)');expect.soft(rules[scope+' :is(button,[tabindex="0"]):focus-visible']?.outline).toBe('3px solid var(--ov-focus)');
  expect.soft(rules[scope+' :is(.player-queue-bar-btn,.player-queue-row-remove)']?.['min-width']).toBe('44px');expect.soft(rules[scope+' :is(.player-queue-bar-btn,.player-queue-row-remove)']?.['min-height']).toBe('44px');
  const mq:string[]=[];css.walkAtRules('media',r=>{mq.push(r.params)});expect.soft(mq).toContain('(forced-colors: active)');expect.soft(mq).toContain('(prefers-reduced-transparency: reduce)');expect.soft(mq).toContain('(prefers-reduced-motion: reduce)');
  delete host.dataset.openVinyl;expect(q().matches(scope)).toBe(false);host.dataset.openVinyl='auto';expect(q().matches(scope)).toBe(true);
  await click(btn('[aria-label="player.queueSheet.close"]'));expect(q().matches(scope)).toBe(false);
  await mount(direct(other,c));expect(q().matches(scope)).toBe(false);
 });
 it('focused music-only action removed by live speech change keeps a visible queue focus owner',async()=>{
  const c=cb();await mount(React.createElement(MobileNowPlayingView,queueProps(other,c)));await openQueue();
  const radio=named('player.menu.trackRadio')!;radio.focus();expect(document.activeElement).toBe(radio);
  await mount(React.createElement(MobileNowPlayingView,queueProps(chapter,c)));
  console.log('live switch focused element',document.activeElement?.tagName,document.activeElement?.className,'queue contains focus',q().contains(document.activeElement));
  expect(document.activeElement).toBe(btn('[aria-label="player.queueSheet.close"]'));expect(c.play).not.toHaveBeenCalled();expect(c.external).not.toHaveBeenCalled();
 });
});

describe('R2 focused music-action removal is scoped to live open kind transition',()=>{
 it.each(['player.menu.artistMix','player.queueSheet.save'])('moves focused %s to surviving close, without triggering it',async(label)=>{
 const c=cb();await mount(React.createElement(React.StrictMode,null,direct(other,c,{mediaKind:'music'}))); const action=named(label)!;action.focus();expect(document.activeElement).toBe(action);
 await mount(React.createElement(React.StrictMode,null,direct(book,c,{mediaKind:'music'})));expect(document.activeElement).toBe(btn('[aria-label="player.queueSheet.close"]'));expect(c.external).not.toHaveBeenCalled();expect(c.play).not.toHaveBeenCalled();noRadio();
 });
 it('preserves focused general playlist and same-kind updates; does not steal on speech to music',async()=>{
 const c=cb();await mount(direct(other,c));const add=named('player.menu.addToPlaylist')!;add.focus();await mount(direct(book,c));expect(document.activeElement).toBe(add);await mount(direct(other,c));expect(document.activeElement).toBe(add);const radio=named('player.menu.trackRadio')!;radio.focus();await mount(direct(other,c,{title:'Updated metadata'}));expect(document.activeElement).toBe(radio);
 });
 it('preserves a focused surviving queue row across music to speech',async()=>{
 const c=cb();await mount(direct(other,c));const row=q().querySelector<HTMLButtonElement>('.player-queue-row-main')!;row.focus();await mount(direct(chapter,c));expect(document.activeElement).toBe(row);expect(c.jump).not.toHaveBeenCalled();
 });
 it('does not steal focus from outside after radio blur, and does not focus a closed sheet',async()=>{
 const c=cb();const outside=document.createElement('button');document.body.append(outside);try{await mount(direct(other,c));named('player.menu.trackRadio')!.focus();outside.focus();expect(document.activeElement).toBe(outside);await mount(direct(book,c));expect(document.activeElement).toBe(outside);await mount(direct(other,c));named('player.menu.trackRadio')!.focus();await mount(direct(book,c,{open:false}));expect(q().contains(document.activeElement)).toBe(false);expect(c.external).not.toHaveBeenCalled();}finally{outside.remove();}
 });
});
