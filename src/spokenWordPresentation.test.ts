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
vi.mock('./components/StemSlidersPanel',()=>({default:()=>null}));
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
describe('Spoken word must never use music vinyl',()=>{
  for (const id of tracks) {
    for (const artwork of [undefined,cover]) {
      it(`home hero ${id}, artwork ${Boolean(artwork)}`,async()=>{
        await mount(React.createElement(HomeHeroPlayer,{...common,envelope:env(id,artwork),albumArt:artwork??'',heroDisplayMode:'vinyl-shades'}));
        assertSpoken(id.startsWith('podcast:') ? 'podcast' : 'audiobook',artwork);
        expect(host.querySelector('[data-testid="home-vinyl-settings-btn"]')).toBeNull();
        expect(host.querySelector('.home-vinyl-universe')).toBeNull();
      });
    }
  }
  for(const id of tracks) for(const artwork of [undefined,cover]) {
    it(`mobile full player ${id}, artwork ${Boolean(artwork)}`,async()=>{
      await mount(React.createElement(MobileNowPlayingView,{...mobileCommon,envelope:env(id,artwork),albumArt:artwork??''}));
      assertSpoken(id.startsWith('podcast:')?'podcast':'audiobook',artwork);
      expect(host.querySelector('[aria-label="Vinyl & colour"]')).toBeNull();
      expect(host.querySelector('.home-view--hypnotic-lite,.fixture-music-style')).toBeNull();
    });
  }
  it('compact Home uses real spoken art and preserves the expand action',async()=>{
    const onOpenNowPlaying=vi.fn();
    await mount(React.createElement(HomeView,{...common,compact:true,onOpenNowPlaying,envelope:env(tracks[1]),albumArt:''}));
    assertSpoken('audiobook');
    expect(host.querySelector('.spoken-art--compact')).not.toBeNull();
    const target=host.querySelector<HTMLElement>('.home-hero-stage')!;
    await act(async()=>target.click());
    expect(onOpenNowPlaying).toHaveBeenCalledTimes(1);
  });
  it('canonical media IDs and explicit schema flags suppress vinyl, even with an opaque or falsely music-labelled envelope',async()=>{
    expect(resolvePlaybackVisualKind({envelopeId:tracks[1],contentType:'music'})).toBe('audiobook');
    expect(resolvePlaybackVisualKind({envelopeId:tracks[2],contentType:'music'})).toBe('audiobook');
    expect(resolvePlaybackVisualKind({envelopeId:'opaque',contentType:'podcast'})).toBe('podcast');
    expect(resolvePlaybackVisualKind({envelopeId:'opaque',contentType:'audiobook'})).toBe('audiobook');
    expect(resolvePlaybackVisualKind({contentType:'unexpected'})).toBe('unknown');
    expect(resolvePlaybackVisualKind({envelopeId:'local:music',contentType:'music'})).toBe('music');
    await mount(React.createElement(HomeHeroPlayer,{...common,mediaKind:'audiobook',envelope:env('opaque',cover),albumArt:cover,heroDisplayMode:'vinyl-shades'}));
    assertSpoken('audiobook',cover);
    await mount(React.createElement(HomeHeroPlayer,{...common,envelope:{...env('opaque'),contentType:'podcast'} as MediaEnvelope,albumArt:'',heroDisplayMode:'vinyl-shades'}));
    assertSpoken('podcast');
  });
  it('TV standard podcast/book identities do not render a record',async()=>{
    for(const id of tracks) for(const artwork of [undefined,cover]){
      await mount(React.createElement(TVPlaybackView,{...common,envelope:env(id,artwork),albumArt:artwork??'',shuffleOn:false,repeatMode:'none',queueCount:0,castActive:false,onShuffleToggle:noop,onRepeatCycle:noop,onOpenQueue:noop,onOpenCast:noop,onBack:noop}));
      assertSpoken(id.startsWith('podcast:')?'podcast':'audiobook',artwork);
    }
  });
  it('legacy widget payload is neutral, current podcast/books use unique static art, and music broadcasts retain vinyl',async()=>{
    await mount(React.createElement(VinylWidgetView));
    const payload={title:'Fixture book',artist:'Fixture voice',playing:true,currentTimeSeconds:1,durationSeconds:120};
    await act(async()=>publishVinylWidgetState(payload));
    assertSpoken('unknown');
    for(const kind of ['podcast','audiobook'] as const) for(const artwork of [undefined,cover]){
      await act(async()=>publishVinylWidgetState({...payload,artworkUrl:artwork,mediaKind:kind,envelopeId:kind==='podcast'?tracks[0]:tracks[1]}));
      assertSpoken(kind,artwork);
    }
    await act(async()=>publishVinylWidgetState({...payload,mediaKind:'music',envelopeId:'local:music'}));
    expect(host.querySelector('.vinyl-disc .vinyl-spin')).not.toBeNull();
  });
  it('music retains a real vinyl and playing rotation',async()=>{
    await mount(React.createElement(HomeHeroPlayer,{...common,envelope:env('local:music',cover),albumArt:cover,heroDisplayMode:'vinyl-shades'}));
    expect(host.querySelector('.vinyl-disc .vinyl-spin')).not.toBeNull();
    expect(host.querySelector('.vinyl-disc.fixture-music-style')).not.toBeNull();
    expect(host.querySelector('[data-testid^="spoken-art-"]')).toBeNull();
  });
  it('a music-to-artwork-less spoken handoff cannot show stale cover or vinyl',async()=>{
    await mount(React.createElement(HomeHeroPlayer,{...common,envelope:env('local:music',cover),albumArt:cover,heroDisplayMode:'vinyl-shades'}));
    await mount(React.createElement(HomeHeroPlayer,{...common,envelope:env(tracks[0]),albumArt:'',heroDisplayMode:'vinyl-shades'}));
    assertSpoken('podcast');
  });
  it('compact player bar shows actual spoken artwork despite vinyl setting and static icon if missing',async()=>{
    saveHeroDisplayMode('vinyl-shades');
    const fakeAudio=(e:MediaEnvelope)=>({title:e.title,artist:e.artist,state:'Playing',envelope:e,currentTimeSeconds:1,durationSeconds:120,volume:0.5,isMuted:false,nativeExoEffectivePlaying:false,seek:noop,beginScrub:noop,endScrub:noop,primePlaybackGesture:noop,play:noop,pause:noop,setVolume:noop,toggleMute:noop} as unknown as PlayerBarProps['audio']);
    const props={shuffleOn:false,repeatMode:'none' as const,thumbUp:false,thumbDown:false,castState:{isActive:false,deviceName:null,deviceIp:null,deviceType:null,volume:50},onOpenCastPicker:noop,onShuffleToggle:noop,onRepeatCycle:noop,onSkipBack:noop,onSkipForward:noop,onThumbUp:noop,onThumbDown:noop,queueOpen:false,queueCount:0,onToggleQueue:noop,lyricsOpen:false,onToggleLyrics:noop,sleepTimerOpen:false,onToggleSleepTimer:noop,sleepTimerLabel:null,onOpenHero:noop};
    for(const kind of ['podcast','audiobook'] as const) {
      const id=kind==='podcast'?tracks[0]:tracks[1];
      await mount(React.createElement(PlayerBar,{...props,audio:fakeAudio(env(id,cover)),artworkUrl:cover}));
      const badge=host.querySelector<HTMLElement>('.player-bar-badge')!;
      expect(badge.dataset.playbackKind).toBe(kind);
      expect(badge.querySelector('img')).not.toBeNull();
      await mount(React.createElement(PlayerBar,{...props,audio:fakeAudio(env(id)),artworkUrl:''}));
      expect(badge.querySelector('img')).toBeNull();
      expect(badge.querySelector('svg')).not.toBeNull();
    }
  });
  it('spoken-word menu suppresses music artwork toggles without hiding ordinary audio controls',async()=>{
    const ActualMenu=(await vi.importActual<typeof import('./components/PlayerBarMoreMenu')>('./components/PlayerBarMoreMenu')).default;
    const props={open:true,onOpenChange:noop,displayMode:'vinyl-shades' as const,sleepTimerOpen:false,sleepTimerLabel:null,onToggleSleepTimer:noop,castActive:false,onOpenCastPicker:noop};
    await mount(React.createElement(ActualMenu,{...props,allowVinylDisplay:false}));
    expect(host.querySelector('[data-action=vinyl-shades]')).toBeNull();
    expect(host.querySelector('[data-action=album-cover]')).toBeNull();
    await mount(React.createElement(ActualMenu,{...props,allowVinylDisplay:true}));
    expect(host.querySelector('[data-action=vinyl-shades]')).not.toBeNull();
  });
  it('car mode uses ordinary media-specific artwork and static missing-art icon, not a record',async()=>{
    for(const kind of ['podcast','audiobook'] as const){
      await mount(React.createElement(CarModeView,{title:common.title,artist:common.artist,albumArt:'',mediaKind:kind,transportEnvelopeId:kind+':qa',state:'Playing',isPlaying:true,volume:.5,isMuted:false,connectRemote:false,onTogglePlay:noop,onSkipBack:noop,onSkipForward:noop,onSetVolume:noop,onToggleMute:noop,onExit:noop}));
      expect(vinyl()).toBeNull();
      expect(host.querySelector(`.car-mode-art[data-playback-kind="${kind}"] svg`)).not.toBeNull();
    }
  });
});
