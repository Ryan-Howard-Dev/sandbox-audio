/** @vitest-environment jsdom */
import React, {act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import type {MediaEnvelope} from './sandboxLayer1';

vi.mock('./i18n',()=>({useTranslation:()=>({t:(key:string)=>key})}));
vi.mock('./hooks/useTrackUniverseStyle',()=>({useTrackUniverseStyle:()=>({universeStyle:{},isArtDriven:false,isMonochrome:false})}));
vi.mock('./vinylVisualSettings',()=>({useVinylVisualStyle:()=>({cssVars:{'--fixture-color':'gold'},vinylClass:'fixture-music-style'})}));
vi.mock('./batterySaverSettings',()=>({loadBatterySaverEnabled:()=>false,subscribeBatterySaver:()=>()=>{}}));
vi.mock('./engineTheme',()=>({readThemeTone:()=> 'Focus'}));
vi.mock('./components/PlayerBarMoreMenu',()=>({default:()=>null}));
vi.mock('./components/LockerMoreMenu',()=>({default:({actions,open}: {actions:Array<{id:string;label:string}>;open:boolean})=>open?React.createElement('div',{},actions.map(a=>React.createElement('button',{'data-action':a.id,key:a.id},a.label))):null}));
vi.mock('./hooks/useMobileShell',()=>({useMobileShell:()=>false}));
vi.mock('./mobile/MobileHomeVinylSettingsSheet',()=>({default:({open}: {open:boolean})=>open?React.createElement('span',{'data-test':'vinyl-settings'}):null}));
vi.mock('./components/HomeIdleDiscovery',()=>({default:()=>null}));
vi.mock('./components/PlayerQueueSheet',()=>({default:()=>null}));

import HomeHeroPlayer from './components/HomeHeroPlayer';
import HomeView from './stations/HomeView';
import MobileNowPlayingView, {type MobileNowPlayingViewProps} from './components/MobileNowPlayingView';
import TVPlaybackView from './stations/TVPlaybackView';
import VinylWidgetView from './stations/VinylWidgetView';
import {publishVinylWidgetState} from './vinylWidget';
import {resolvePlaybackVisualKind} from './spokenWordPlayback';
import PlayerBar,{type PlayerBarProps} from './components/PlayerBar';
import CarModeView from './stations/CarModeView';
import {saveHeroDisplayMode} from './heroDisplaySettings';
import {DEFAULT_STEM_GAIN_STATE} from './stemPlaybackEngine';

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
  host=document.createElement('div');host.className='shell-root shell-root--tv';document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();Bus.channels.clear();vi.unstubAllGlobals();});

const label=(text:string)=>host.querySelector<HTMLButtonElement>('button[aria-label="'+text+'"]');
const stem=(enabled=false,stemsAvailable=false,stemsLoading=false)=>({enabled,stemsAvailable,stemsLoading,blocked:false,onEnabledChange:vi.fn(),onGainChange:vi.fn(),gains:DEFAULT_STEM_GAIN_STATE});
const assertNoMusicTransport=()=>{expect(label('player.shuffle')).toBeNull();expect(label('player.repeat')).toBeNull();expect(label('Shuffle')).toBeNull();expect(label('Repeat: none')).toBeNull();};
const barAudio=(e:MediaEnvelope)=>({title:e.title,artist:e.artist,state:'Playing',envelope:e,currentTimeSeconds:1,durationSeconds:120,volume:0.5,isMuted:false,nativeExoEffectivePlaying:false,seek:noop,beginScrub:noop,endScrub:noop,primePlaybackGesture:noop,play:noop,pause:noop,setVolume:noop,toggleMute:noop} as unknown as PlayerBarProps['audio']);
const barProps={shuffleOn:false,repeatMode:'none' as const,thumbUp:false,thumbDown:false,castState:{isActive:false,deviceName:null,deviceIp:null,deviceType:null,volume:50},onOpenCastPicker:noop,onShuffleToggle:noop,onRepeatCycle:noop,onSkipBack:noop,onSkipForward:noop,onThumbUp:noop,onThumbDown:noop,queueOpen:false,queueCount:0,onToggleQueue:noop,lyricsOpen:false,onToggleLyrics:noop,sleepTimerOpen:false,onToggleSleepTimer:noop,sleepTimerLabel:null,onOpenHero:undefined};
describe('Actual now-playing media-specific control polish',()=>{
 it('normal music hides unavailable stems notice on desktop and mobile while retaining music transport',async()=>{
   const e=env('local:music');
   await mount(React.createElement(HomeView,{...common,envelope:e,albumArt:'',showMobileShell:false,stemSliders:stem()}));
   expect(host.textContent).not.toContain('stems.notCached');
   await mount(React.createElement(MobileNowPlayingView,{...mobileCommon,envelope:e,albumArt:'',showMobileShell:true,stemSliders:stem()}));
   expect(host.textContent).not.toContain('stems.notCached');expect(label('player.shuffle')).not.toBeNull();expect(label('player.repeat')).not.toBeNull();expect(vinyl()).not.toBeNull();
 });
 it('active or available music stems remain accessible, including enabled-but-unavailable feedback',async()=>{
   const e=env('local:music');
   await mount(React.createElement(HomeView,{...common,envelope:e,albumArt:'',showMobileShell:false,stemSliders:stem(true)}));
   expect(host.textContent).toContain('stems.notCached');
   await mount(React.createElement(MobileNowPlayingView,{...mobileCommon,envelope:e,albumArt:'',showMobileShell:true,stemSliders:stem(true)}));
   expect(host.textContent).toContain('stems.notCached');
   await mount(React.createElement(MobileNowPlayingView,{...mobileCommon,envelope:e,albumArt:'',showMobileShell:true,stemSliders:stem(false,true)}));
   expect(host.textContent).toContain('stems.enableMix');
   expect(host.querySelector('input[aria-label="stems.vocals"]')).not.toBeNull();
 });
 for(const kind of ['podcast','audiobook'] as const){
  it(kind+' mobile speech hides music controls and stale stems; play/skip/queue still operate',async()=>{
    const e=env(kind==='podcast'?tracks[0]:tracks[1]);
    const back=vi.fn(),forward=vi.fn(),queue=vi.fn(),play=vi.fn();
    await mount(React.createElement(MobileNowPlayingView,{...mobileCommon,envelope:e,albumArt:'',showMobileShell:true,stemSliders:stem(true,true),onSkipBack:back,onSkipForward:forward,onOpenQueue:queue,onTogglePlay:play}));
    assertNoMusicTransport();
    expect(host.textContent).not.toContain('stems.enableMix');expect(host.textContent).not.toContain('stems.notCached');
    expect(vinyl()).toBeNull();expect(label('Seek backward')).not.toBeNull();expect(label('Seek forward')).not.toBeNull();
    await act(async()=>{label('Seek backward')!.click();label('Seek forward')!.click();label('player.queue')!.click();label('player.pause')!.click();});
    expect(back).toHaveBeenCalledOnce();expect(forward).toHaveBeenCalledOnce();expect(queue).toHaveBeenCalledOnce();expect(play).toHaveBeenCalledOnce();
  });
  it(kind+' desktop Home omits stale stems from prior music',async()=>{
    const e=env(kind==='podcast'?tracks[0]:tracks[1]);
    await mount(React.createElement(HomeView,{...common,envelope:e,albumArt:'',showMobileShell:false,stemSliders:stem(true,true)}));
    expect(host.textContent).not.toContain('stems.enableMix');
  });
  it(kind+' desktop bar excludes shuffle and repeat',async()=>{
    const e=env(kind==='podcast'?tracks[0]:tracks[1]);
    await mount(React.createElement(PlayerBar,{...barProps,audio:barAudio(e),artworkUrl:''}));
    assertNoMusicTransport();expect(label('player.shuffle')).toBeNull();expect(label('player.repeat')).toBeNull();
  });
  it(kind+' TV speech transport excludes shuffle and repeat but retains queue and D-pad',async()=>{
    const e=env(kind==='podcast'?tracks[0]:tracks[1]);const queue=vi.fn(),back=vi.fn();
    await mount(React.createElement(TVPlaybackView,{...common,envelope:e,albumArt:'',shuffleOn:false,repeatMode:'none',queueCount:0,castActive:false,onShuffleToggle:noop,onRepeatCycle:noop,onOpenQueue:queue,onOpenCast:noop,onBack:noop,onSkipBack:back}));
    assertNoMusicTransport();const seek=label('Seek backward')!;await act(async()=>{seek.click();label('Queue')!.click();});expect(back).toHaveBeenCalledOnce();expect(queue).toHaveBeenCalledOnce();
    seek.focus();const event=new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true,cancelable:true});await act(async()=>seek.dispatchEvent(event));expect(document.activeElement).toBe(label('Pause'));
  });
 }
 it('music TV and desktop bar retain shuffle and repeat controls',async()=>{
   const e=env('local:music');await mount(React.createElement(PlayerBar,{...barProps,audio:barAudio(e),artworkUrl:''}));expect(label('player.shuffle')).not.toBeNull();expect(label('player.repeat')).not.toBeNull();
   await mount(React.createElement(TVPlaybackView,{...common,envelope:e,albumArt:'',shuffleOn:false,repeatMode:'none',queueCount:0,castActive:false,onShuffleToggle:noop,onRepeatCycle:noop,onOpenQueue:noop,onOpenCast:noop,onBack:noop}));expect(label('Shuffle')).not.toBeNull();expect(label('Repeat: none')).not.toBeNull();
 });
});
