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
it('empty start changes cannot authorize movement or compatibility click',async()=>{
 const c=callbacks();await mount(bar(c));const el=metadata();
 await act(async()=>{dispatch(el,'touchstart',[touch(1,50,260)],[]);dispatch(el,'touchmove',[touch(1,50,150)]);dispatch(el,'touchend',[],[touch(1,50,150)]);click(el)});
 expect(c.open).not.toHaveBeenCalled();await swipe(el,2);expect(c.open).toHaveBeenCalledOnce();
});
it('multiple changed contacts with single live contact are refused',async()=>{
 const c=callbacks();await mount(bar(c,'podcast:fixture:episode'));const el=metadata();
 await act(async()=>{dispatch(el,'touchstart',[touch(1,50,260)],[touch(1,50,260),touch(2,50,260)]);dispatch(el,'touchmove',[touch(1,50,150)]);dispatch(el,'touchend',[],[touch(1,50,150)]);click(el)});
 expect(c.open).not.toHaveBeenCalled();await swipe(el,2);expect(c.open).toHaveBeenCalledOnce();
});
it('absent start identifier cannot appear to match missing second identifier',async()=>{
 const c=callbacks();await mount(bar(c,'audiobook:fixture'));const el=metadata();
 const missing={clientX:50,clientY:260} as ReturnType<typeof touch>;
 await act(async()=>{dispatch(el,'touchstart',[missing],[missing]);dispatch(el,'touchmove',[{...missing,clientY:150}]);dispatch(el,'touchend',[],[missing]);click(el)});
 expect(c.open).not.toHaveBeenCalled();await swipe(el,2);expect(c.open).toHaveBeenCalledOnce();
});
it('document-wide malformed start while contact active revokes ownership',async()=>{
 const c=callbacks();await mount(bar(c));const el=metadata();
 await act(async()=>{dispatch(el,'touchstart',[touch(1,50,260)]);dispatch(document.body,'touchstart',[touch(1,50,260)],[touch(2,50,260)]);dispatch(el,'touchmove',[touch(1,50,150)]);dispatch(el,'touchend',[],[touch(1,50,150)]);click(el)});
 expect(c.open).not.toHaveBeenCalled();await swipe(el,3);expect(c.open).toHaveBeenCalledOnce();
});
it('legal matching signed contact identity remains valid on compact hero',async()=>{
 const c=callbacks();await mount(React.createElement(HomeHeroPlayer,{...common,envelope:env(),albumArt:'',compact:true,onExpand:c.open,showMobileShell:true}));
 const el=host.querySelector('.home-hero-stage')!;await swipe(el,-7);await act(async()=>click(el));expect(c.open).toHaveBeenCalledOnce();
});
