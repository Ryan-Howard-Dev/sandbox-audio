/** @vitest-environment jsdom */
import React, {act} from 'react';
import postcss from 'postcss';
import {readFileSync} from 'node:fs';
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
  host=document.createElement('div');host.className='shell-root shell-root--mobile-nav shell-root--now-playing-open shell-root--home-active-wash';host.dataset.openVinyl='day';document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();Bus.channels.clear();vi.unstubAllGlobals();});

const rules=postcss.parse(readFileSync('src/components/HomeHeroPlayerGlassPilot.css','utf8'));
const hostSelector='.shell-root[data-open-vinyl] .mobile-now-playing.mobile-now-playing--unified:has(> .mobile-np-main--unified > .home-center-column.home-hero-glass-pilot[data-hero-glass-pilot="true"])';
function declarations(selector:string){
 const result:Record<string,string>={};
 rules.walkRules(rule=>{if(rule.selector.trim()===selector && !(rule.parent?.type==='atrule' && rule.parent.name==='media'))rule.walkDecls(d=>{result[d.prop]=d.value;});});
 return result;
}
const mobile=()=>host.querySelector<HTMLElement>('.mobile-now-playing--unified')!;
describe('fullscreen Open Vinyl layout contract with real MobileNowPlayingView DOM',()=>{
 it('one opaque-backed mineral room; no section veils; main scrolls and content never shrinks',async()=>{
   const queue=vi.fn(),play=vi.fn(),close=vi.fn();
   saveHeroDisplayMode('vinyl-shades');
   await mount(React.createElement(MobileNowPlayingView,{...mobileCommon,title:'Field Sketch 01',showMobileShell:true,onOpenQueue:queue,onTogglePlay:play,onClose:close,envelope:env('local:music'),albumArt:''}));
   const sheet=mobile();expect(sheet.dataset.playbackKind).toBe('music');
   expect(sheet.querySelector(':scope > .mobile-np-main--unified > .home-center-column.home-hero-glass-pilot[data-hero-glass-pilot="true"]')).not.toBeNull();
   expect(sheet.querySelector('.vinyl-disc')).not.toBeNull();
   expect(sheet.querySelector('.home-hero-glass-tonearm')).not.toBeNull();
   expect(sheet.querySelector('.vinyl-spin')).not.toBeNull();
   expect(sheet.querySelector(':scope > .mobile-np-drag-zone > header.mobile-np-header--unified')).not.toBeNull();
   expect(sheet.querySelector(':scope > footer.mobile-np-footer--unified')).not.toBeNull();
   const queueButton=sheet.querySelector<HTMLButtonElement>('.mobile-np-footer-leading button')!;
   await act(async()=>queueButton.click());expect(queue).toHaveBeenCalledOnce();
   const transport=sheet.querySelector<HTMLButtonElement>('.home-console-play')!;
   await act(async()=>transport.click());expect(play).toHaveBeenCalledOnce();
   const hostDecl=declarations(hostSelector);
   expect(hostDecl['background-color']).toBe('var(--hero-room-solid)');
   expect(hostDecl['background-image']).toBe('var(--hero-room-glass)');
   expect(hostDecl['align-items']).toBe('stretch');expect(hostDecl['justify-content']).toBe('flex-start');
   expect(declarations(hostSelector+' > .mobile-np-main--unified')['overflow-y']).toBe('auto');
   expect(declarations(hostSelector+' > .mobile-np-main--unified')['justify-content']).toBe('flex-start');
   expect(declarations(hostSelector+' .home-center-column.home-hero-glass-pilot')['flex']).toBe('0 0 auto');
   expect(declarations(hostSelector+' .home-center-column.home-hero-glass-pilot')['margin-block']).toBe('auto');
   expect(declarations(hostSelector+' .home-hero-stage > .home-vinyl-universe')['--np-disc-size']).toBe('min(72vw, max(10rem, 51dvh), 20rem)');
   expect(declarations(hostSelector+' .home-vinyl-universe :is(.home-vinyl-disc.vinyl-disc,.home-hero-poster-wrap)')['aspect-ratio']).toBe('1');
   expect(declarations(hostSelector+' .mobile-np-footer--unified')['grid-template-columns']).toBe('repeat(auto-fit,minmax(min(100%,44px),1fr))');
   expect(declarations(hostSelector+' .home-controls-group--transport')['flex-wrap']).toBe('wrap');
   expect(declarations(hostSelector+' :is(.mobile-np-header--unified,.mobile-np-footer--unified,.home-featured-meta,.resolving-playback-banner,.home-hero-display-toggle,.home-vinyl-collapse)::before').content).toBe('none');
 });
 it('speech retains original artwork, no vinyl, and same safe fullscreen shell',async()=>{
  await mount(React.createElement(MobileNowPlayingView,{...mobileCommon,showMobileShell:true,envelope:env('audiobook:local-1',cover),albumArt:cover}));
  const sheet=mobile();expect(sheet.dataset.playbackKind).toBe('audiobook');
  assertSpoken('audiobook',cover);expect(sheet.querySelector('[aria-label="Vinyl & colour"]')).toBeNull();
  expect(sheet.querySelector('.home-hero-glass-pilot')).not.toBeNull();
  expect(declarations(hostSelector+' > .mobile-np-main--unified')['overflow-y']).toBe('auto');
 });
});
