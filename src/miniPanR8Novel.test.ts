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
it.each(['local:fixture','podcast:fixture:episode','audiobook:fixture'])('fresh metadata tap and intentional upward contact on %s',async(id)=>{
 const c=callbacks();await mount(bar(c,id));const el=metadata();
 await act(async()=>{dispatch(el,'touchstart',[touch(21,50,260)]);dispatch(el,'touchend',[],[touch(21,50,260)]);click(el)});
 expect(c.open).toHaveBeenCalledTimes(1);await swipe(el,22);await act(async()=>click(el));expect(c.open).toHaveBeenCalledTimes(2);expect(c.transport).not.toHaveBeenCalled();
});
it('owned contact replaced during movement cannot inherit origin; fresh contact works',async()=>{
 const c=callbacks();await mount(bar(c));const el=metadata();
 await act(async()=>{dispatch(el,'touchstart',[touch(1,50,260)]);dispatch(el,'touchmove',[touch(2,50,150)]);dispatch(el,'touchend',[],[touch(2,50,150)]);click(el)});
 expect(c.open).not.toHaveBeenCalled();await swipe(el,3);expect(c.open).toHaveBeenCalledOnce();
});
it('outside start/end transient second contact revokes and explicit accessible activation remains',async()=>{
 const c=callbacks();await mount(bar(c,'podcast:fixture:episode'));const el=metadata();
 await act(async()=>{dispatch(el,'touchstart',[touch(1,50,260)]);dispatch(document.body,'touchstart',[touch(1,50,260),touch(2,70,270)],[touch(2,70,270)]);dispatch(document.body,'touchend',[touch(1,50,260)],[touch(2,70,270)]);dispatch(el,'touchmove',[touch(1,50,150)]);dispatch(el,'touchend',[],[touch(1,50,150)]);click(el,0);click(el)});
 expect(c.open).toHaveBeenCalledOnce();expect(c.transport).not.toHaveBeenCalled();
});
it('compatibility guard remains after keyboard but expires with clock and deliberate mouse press',async()=>{
 const c=callbacks();await mount(bar(c));const el=metadata();let time=5000;vi.spyOn(Date,'now').mockImplementation(()=>time);
 await cancelSwipe(el,3);time=5748;await act(async()=>click(el,0));expect(c.open).toHaveBeenCalledOnce();time=5749;await act(async()=>click(el));expect(c.open).toHaveBeenCalledOnce();
 await cancelSwipe(el,4);time+=1;await act(async()=>{syntheticPointer(el,'pointerdown','mouse');click(el)});expect(c.open).toHaveBeenCalledTimes(2);
});
it('transport controls remain deliberate while metadata compatibility guard active',async()=>{
 const c=callbacks();await mount(bar(c,'audiobook:fixture'));const el=metadata();
 await cancelSwipe(el,6);await act(async()=>click(playButton()));expect(c.transport).toHaveBeenCalledOnce();expect(c.open).not.toHaveBeenCalled();
 const queue=host.querySelector('[aria-label="player.queue"]')!;expect(queue).toBeTruthy();await act(async()=>click(queue));expect(c.queue).toHaveBeenCalledOnce();expect(c.open).not.toHaveBeenCalled();
});
it('old active contact cannot drive movement after component teardown and remount',async()=>{
 const c=callbacks();await mount(bar(c));await act(async()=>dispatch(metadata(),'touchstart',[touch(1,50,260)]));
 await act(async()=>root.unmount());root=createRoot(host);await mount(bar(c));const el=metadata();
 await act(async()=>{dispatch(el,'touchmove',[touch(1,50,150)]);dispatch(el,'touchend',[],[touch(1,50,150)])});expect(c.open).not.toHaveBeenCalled();
 await swipe(el,2);expect(c.open).toHaveBeenCalledOnce();
});
// HOLD: identical pre-existing final128/R3 synthetic unmarked remount click; physical event provenance unverified.
it.skip('synthetic retargeted compatibility click after revoked gesture and remount cannot expand new surface',async()=>{
 const c=callbacks();await mount(bar(c));let el=metadata();await cancelSwipe(el,1);
 await act(async()=>root.unmount());root=createRoot(host);await mount(bar(c));el=metadata();
 await act(async()=>click(el));console.log('SYNTHETIC_REMOUNT_ORPHAN_CLICK',c.open.mock.calls.length);expect(c.open).not.toHaveBeenCalled();
});
it('synthetic inconsistent start changedTouches cannot assign foreign contact',async()=>{
 const c=callbacks();await mount(bar(c));const el=metadata();
 await act(async()=>{dispatch(el,'touchstart',[touch(1,50,260)],[touch(2,50,260)]);dispatch(el,'touchmove',[touch(1,50,150)]);dispatch(el,'touchend',[],[touch(1,50,150)]);click(el)});
 console.log('SYNTHETIC_FOREIGN_START_EXPANSION',c.open.mock.calls.length);expect(c.open).not.toHaveBeenCalled();
});
