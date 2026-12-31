/** @vitest-environment jsdom */
import React, {act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import type {MediaEnvelope} from './sandboxLayer1';
vi.mock('./i18n',()=>({useTranslation:()=>({t:(key:string)=>key})}));
vi.mock('./hooks/useTrackUniverseStyle',()=>({useTrackUniverseStyle:()=>({universeStyle:{},isArtDriven:false,isMonochrome:false})}));
vi.mock('./vinylVisualSettings',()=>({useVinylVisualStyle:()=>({cssVars:{'--fixture-color':'gold'},vinylClass:'fixture-music-style'})}));
vi.mock('./batterySaverSettings',()=>({loadBatterySaverEnabled:()=>false,subscribeBatterySaver:()=>()=>{}}));
vi.mock('./engineTheme',()=>({readThemeTone:()=> 'Light Canvas'}));
vi.mock('./components/PlayerBarMoreMenu',()=>({default:()=>null}));
vi.mock('./components/LockerMoreMenu',()=>({default:()=>null}));
vi.mock('./hooks/useMobileShell',()=>({useMobileShell:()=>true}));
vi.mock('./mobile/MobileHomeVinylSettingsSheet',()=>({default:()=>null}));
vi.mock('./components/HomeIdleDiscovery',()=>({default:()=>null}));
vi.mock('./components/StemSlidersPanel',()=>({default:()=>null}));
import PlayerBar,{type PlayerBarProps} from './components/PlayerBar';
import HomeHeroPlayer from './components/HomeHeroPlayer';
import {useVerticalPanExpand} from './mobile/useVerticalPanExpand';
const noop=()=>{};
const env=(envelopeId='local:fixture'):MediaEnvelope=>({envelopeId,title:'Original fixture metadata',artist:'Fixture',album:'Fixture',url:'',durationSeconds:120,provider:'local-vault',transport:'element-src',sourceId:'fixture'});
const common={title:'Original fixture metadata',artist:'Fixture',album:'Fixture',state:'Paused' as const,isPlaying:false,hasLoadedTrack:true,trueIdle:false,currentTimeSeconds:0,durationSeconds:120,onTogglePlay:noop,onPlayFeatured:noop,onRestart:noop,onSeek:noop,onSkipBack:noop,onSkipForward:noop};
const barProps={shuffleOn:false,repeatMode:'none' as const,thumbUp:false,thumbDown:false,castState:{isActive:false,deviceName:null,deviceIp:null,deviceType:null,volume:50},onOpenCastPicker:noop,onShuffleToggle:noop,onRepeatCycle:noop,onSkipBack:noop,onSkipForward:noop,onThumbUp:noop,onThumbDown:noop,queueOpen:false,queueCount:0,onToggleQueue:noop,lyricsOpen:false,onToggleLyrics:noop,sleepTimerOpen:false,onToggleSleepTimer:noop,sleepTimerLabel:null};
const callbacks=()=>({open:vi.fn(),transport:vi.fn(),queue:vi.fn(),skip:vi.fn(),play:vi.fn(),pause:vi.fn(),prime:vi.fn()});
type C=ReturnType<typeof callbacks>;
const audio=(e:MediaEnvelope,c:C)=>({title:e.title,artist:e.artist,state:'Paused',envelope:e,currentTimeSeconds:0,durationSeconds:120,volume:0.5,isMuted:false,nativeExoEffectivePlaying:false,seek:noop,beginScrub:noop,endScrub:noop,primePlaybackGesture:c.prime,play:c.play,pause:c.pause,setVolume:noop,toggleMute:noop} as unknown as PlayerBarProps['audio']);
let host:HTMLDivElement,root:Root;
const mount=async(node:React.ReactNode)=>{await act(async()=>root.render(node))};
const bar=(c:C,id='local:fixture',enabled=true)=>React.createElement(PlayerBar,{...barProps,audio:audio(env(id),c),artworkUrl:'',tidalMini:true,embedded:true,onOpenHero:enabled?c.open:undefined,onSkipForward:c.skip,onToggleQueue:c.queue,localPlaybackOverride:{currentTimeSeconds:0,isPlaying:false,onTogglePlay:c.transport,onSeek:noop}});
const metadata=()=>host.querySelector<HTMLElement>('.player-bar-track--tidal-mini')!;
const playButton=()=>host.querySelector<HTMLButtonElement>('.player-bar-tidal-lead-play')!;
const touch=(identifier:number,clientX:number,clientY:number)=>({identifier,clientX,clientY});
const dispatch=(el:Element,type:string,touches:ReturnType<typeof touch>[],changedTouches=touches)=>{const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperties(e,{touches:{value:touches},changedTouches:{value:changedTouches}});el.dispatchEvent(e)};
const click=(el:Element,detail=1)=>el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,detail}));
const swipe=async(el:Element,id=1)=>{await act(async()=>{dispatch(el,'touchstart',[touch(id,50,260)]);dispatch(el,'touchmove',[touch(id,53,180)]);dispatch(el,'touchend',[],[touch(id,53,180)]);})};
function HookFixture({enabled,open}:{enabled:boolean,open:()=>void}){const {consumeSwipeClick,...events}=useVerticalPanExpand({enabled,onExpand:open});return React.createElement('div',{id:'hook-fixture',...events,role:'button',onClick:(e:React.MouseEvent)=>{if(!(consumeSwipeClick as (key?:boolean)=>boolean)(e.detail===0))open()}},'fixture')};
beforeEach(()=>{(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;localStorage.clear();host=document.createElement('div');host.className='shell-root shell-root--mobile-nav';document.body.append(host);root=createRoot(host)});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks()});

const syntheticPointer=(el:Element,type:string,pointerType:'mouse'|'pen'|'touch')=>{const e=new MouseEvent(type,{bubbles:true,cancelable:true});Object.defineProperty(e,'pointerType',{value:pointerType});el.dispatchEvent(e)};
const cancelSwipe=async(el:Element,id=1)=>{await act(async()=>{dispatch(el,'touchstart',[touch(id,50,260)]);dispatch(el,'touchcancel',[],[touch(id,50,260)])})};
it('absent changedTouches cannot create compatibility click expansion',async()=>{
 const c=callbacks();await mount(bar(c));const el=metadata();
 await act(async()=>{dispatch(el,'touchstart',[touch(1,50,260)]);dispatch(el,'touchend',[],[]);click(el)});
 expect(c.open).not.toHaveBeenCalled();await swipe(el,2);expect(c.open).toHaveBeenCalledOnce();
});
it('matching owned end outside surface revokes stale movement and compatible click',async()=>{
 const c=callbacks();await mount(bar(c));const el=metadata();
 await act(async()=>{dispatch(el,'touchstart',[touch(1,50,260)]);dispatch(document.body,'touchend',[],[touch(1,50,260)])});
 await act(async()=>{dispatch(el,'touchmove',[touch(1,50,150)]);click(el)});expect(c.open).not.toHaveBeenCalled();
 await swipe(el,2);expect(c.open).toHaveBeenCalledOnce();
});
it('outside global cancel is passive and cannot leave pending ownership',async()=>{
 const c=callbacks();await mount(bar(c));const el=metadata();let reached=0,prevented=false;
 const observe=(event:Event)=>{reached++;prevented=event.defaultPrevented};document.body.addEventListener('touchcancel',observe);
 try{await act(async()=>{dispatch(el,'touchstart',[touch(1,50,260)]);dispatch(document.body,'touchcancel',[],[touch(1,50,260)]);dispatch(el,'touchmove',[touch(1,50,150)]);click(el)});
 expect(reached).toBe(1);expect(prevented).toBe(false);expect(c.open).not.toHaveBeenCalled();await swipe(el,2);expect(c.open).toHaveBeenCalledOnce();
 }finally{document.body.removeEventListener('touchcancel',observe)}
});
it('synthetic compatibility guard is consumed once at 749 ms, expires exactly at 750 ms',async()=>{
 const c=callbacks();await mount(bar(c));const el=metadata();let now=1000;vi.spyOn(Date,'now').mockImplementation(()=>now);
 await cancelSwipe(el,1);now=1749;await act(async()=>click(el));expect(c.open).not.toHaveBeenCalled();
 await act(async()=>click(el));expect(c.open).toHaveBeenCalledOnce();
 now=2000;await cancelSwipe(el,2);now=2750;await act(async()=>click(el));expect(c.open).toHaveBeenCalledTimes(2);
});
it('actual fresh mouse and pen pointer press bypass canceled-touch guard',async()=>{
 const c=callbacks();await mount(bar(c));const el=metadata();let now=1000;vi.spyOn(Date,'now').mockImplementation(()=>now);
 for(const [i,kind] of ['mouse','pen'].entries()){
  await cancelSwipe(el,i+1);now+=1;
  await act(async()=>{syntheticPointer(el,'pointerdown',kind as 'mouse'|'pen');syntheticPointer(el,'pointerup',kind as 'mouse'|'pen');click(el)});
  expect(c.open).toHaveBeenCalledTimes(i+1);
 }
});
it('touch pointerdown does not bypass unconsumed compatibility guard; accessible click still works',async()=>{
 const c=callbacks();await mount(bar(c));const el=metadata();let now=1000;vi.spyOn(Date,'now').mockImplementation(()=>now);
 await cancelSwipe(el,1);now=1001;
 await act(async()=>{syntheticPointer(el,'pointerdown','touch');syntheticPointer(el,'pointerup','touch');click(el,0);click(el)});
 expect(c.open).toHaveBeenCalledOnce();
});
it('actual compact hero outside transient multitouch revokes without affecting fresh press',async()=>{
 const c=callbacks();await mount(React.createElement(HomeHeroPlayer,{...common,envelope:env(),albumArt:'',compact:true,onExpand:c.open,showMobileShell:true}));
 const el=host.querySelector('.home-hero-stage')!;expect(el).toBeTruthy();
 await act(async()=>{dispatch(el,'touchstart',[touch(1,50,260)]);dispatch(document.body,'touchstart',[touch(1,50,260),touch(2,70,270)],[touch(2,70,270)]);dispatch(document.body,'touchend',[touch(1,50,260)],[touch(2,70,270)]);dispatch(el,'touchmove',[touch(1,50,150)]);dispatch(el,'touchend',[],[touch(1,50,150)]);click(el)});
 expect(c.open).not.toHaveBeenCalled();
 await act(async()=>{syntheticPointer(el,'pointerdown','mouse');syntheticPointer(el,'pointerup','mouse');click(el)});expect(c.open).toHaveBeenCalledOnce();
 await swipe(el,3);expect(c.open).toHaveBeenCalledTimes(2);
});
it('passive global ownership listeners are removed on disable and unmount',async()=>{
 const c=callbacks();const a=vi.spyOn(document,'addEventListener'),r=vi.spyOn(document,'removeEventListener');
 const captureNames=new Set(['touchstart','touchend','touchcancel']);
 const additions=()=>a.mock.calls.filter(x=>captureNames.has(x[0])&&typeof x[2]==='object'&&x[2]?.capture===true&&x[2]?.passive===true);
 await mount(React.createElement(HookFixture,{enabled:true,open:c.open}));expect(additions()).toHaveLength(3);
 await mount(React.createElement(HookFixture,{enabled:false,open:c.open}));for(const [event,listener] of additions())expect(r.mock.calls.some(x=>x[0]===event&&x[1]===listener&&x[2]===true)).toBe(true);
 await mount(React.createElement(HookFixture,{enabled:true,open:c.open}));expect(additions()).toHaveLength(6);
 await mount(null);for(const [event,listener] of additions())expect(r.mock.calls.some(x=>x[0]===event&&x[1]===listener&&x[2]===true)).toBe(true);
});
it('global outside secondary contact when idle does not affect next legitimate metadata tap',async()=>{
 const c=callbacks();await mount(bar(c));const el=metadata();await act(async()=>{dispatch(document.body,'touchstart',[touch(1,50,260),touch(2,80,240)]);dispatch(document.body,'touchend',[],[touch(1,50,260),touch(2,80,240)]);dispatch(el,'touchstart',[touch(3,50,260)]);dispatch(el,'touchend',[],[touch(3,50,260)]);click(el)});
 expect(c.open).toHaveBeenCalledOnce();expect(c.transport).not.toHaveBeenCalled();
});
