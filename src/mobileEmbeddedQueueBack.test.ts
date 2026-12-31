/** @vitest-environment jsdom */
import React,{act,useRef,useState} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import type {MediaEnvelope} from './sandboxLayer1';

const native=vi.hoisted(()=>({back:undefined as (()=>void)|undefined,minimizeApp:vi.fn(async()=>{}),remove:vi.fn(async()=>{})}));
vi.mock('@capacitor/app',()=>({App:{addListener:vi.fn(async(name:string,fn:()=>void)=>{
 if(name!=='backButton')throw Error(name);native.back=fn;return {remove:native.remove};
}),minimizeApp:native.minimizeApp}}));
vi.mock('./platformEnv',async(importOriginal)=>({...await importOriginal<typeof import('./platformEnv')>(),isAndroid:()=>true}));
vi.mock('./i18n',()=>({useTranslation:()=>({t:(key:string)=>key})}));
vi.mock('./hooks/useTrackUniverseStyle',()=>({useTrackUniverseStyle:()=>({universeStyle:{},isArtDriven:false,isMonochrome:false})}));
vi.mock('./vinylVisualSettings',()=>({useVinylVisualStyle:()=>({cssVars:{},vinylClass:''})}));
vi.mock('./batterySaverSettings',()=>({loadBatterySaverEnabled:()=>false,subscribeBatterySaver:()=>()=>{}}));
vi.mock('./engineTheme',()=>({readThemeTone:()=> 'Light Canvas'}));
vi.mock('./components/PlayerBarMoreMenu',()=>({default:()=>null}));
vi.mock('./components/LockerMoreMenu',()=>({default:()=>null}));
vi.mock('./hooks/useMobileShell',()=>({useMobileShell:()=>false}));
vi.mock('./mobile/MobileHomeVinylSettingsSheet',()=>({default:()=>null}));
vi.mock('./components/HomeIdleDiscovery',()=>({default:()=>null}));
vi.mock('./components/StemSlidersPanel',()=>({default:()=>null}));
import MobileNowPlayingView,{type MobileNowPlayingViewProps} from './components/MobileNowPlayingView';
import {useAndroidBackNavigation} from './hooks/useAndroidBackNavigation';
import {overlayDepthFromState} from './hooks/useDismissableOverlay';

const shell=readFileSync(process.cwd()+'/src/sandboxLayer3.tsx','utf8');
const ast=ts.createSourceFile('sandboxLayer3.tsx',shell,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
let shellCallback:ts.ArrowFunction|undefined;
function walk(n:ts.Node){
 if(ts.isVariableDeclaration(n)&&n.name.getText(ast)==='handleShellBack'&&n.initializer&&ts.isCallExpression(n.initializer)){
  const arg=n.initializer.arguments[0];if(ts.isArrowFunction(arg))shellCallback=arg;
 }
 ts.forEachChild(n,walk);
}
walk(ast);if(!shellCallback)throw Error('Actual shell callback missing');
const callbackText=ts.transpileModule('const callback='+shellCallback.getText(ast)+';',{
 compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}
}).outputText;
function actualCallback(scope:Record<string,unknown>):()=>boolean {
 return new Function(...Object.keys(scope),callbackText+'\nreturn callback;')(...Object.values(scope));
}
class Bus extends EventTarget {postMessage(){} close(){}}
const noop=()=>{};
const env=(envelopeId:string):MediaEnvelope=>({envelopeId,title:'Synthetic chapter',artist:'Fixture',album:'Fixture',durationSeconds:120,url:'https://example.invalid/fixture',provider:'https',transport:'element-src',sourceId:'fixture'});
const music=env('local:fixture-music'),book=env('audiobook:fixture-book'),podcast=env('podcast:feed:episode');
const calls=()=>({play:vi.fn(),next:vi.fn(),back:vi.fn(),seek:vi.fn(),openExternal:vi.fn(),setStation:vi.fn(),parentClose:vi.fn(),cast:vi.fn(),overlay:vi.fn()});
type Calls=ReturnType<typeof calls>;
let host:HTMLDivElement,root:Root;
beforeEach(()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;vi.stubGlobal('BroadcastChannel',Bus);
 window.history.replaceState(null,'');native.back=undefined;native.minimizeApp.mockClear();
 localStorage.clear();host=document.createElement('div');document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();window.history.replaceState(null,'');vi.unstubAllGlobals();});
function Boundary({c,initialKind=music,priority=false,withQueue=true}:{c:Calls,initialKind?:MediaEnvelope,priority?:boolean,withQueue?:boolean}){
 const [parent,setParent]=useState(true);
 const [active,setActive]=useState(initialKind);
 const [queueEligible,setQueueEligible]=useState(withQueue);
 const [top,setTop]=useState(priority);
 const mobileNowPlayingOpenRef=useRef(parent);mobileNowPlayingOpenRef.current=parent;
 const embeddedQueueBackRef=useRef<(()=>boolean)|null>(null);
 const setMobileNowPlayingOpen=(open:boolean)=>{if(!open)c.parentClose();setParent(open);};
 const onBack=actualCallback({
  playerAddToPlaylistOpen:top,mixRadioSaveOpen:false,lyricsDrawerOpen:false,
  closeSandboxOverlay:(close:()=>void)=>{c.overlay();close();},setPlayerAddToPlaylistOpen:setTop,
  mobileNowPlayingOpenRef,embeddedQueueBackRef,isNowPlayingSheetDomOpen:()=>false,setMobileNowPlayingOpen,
  podcastChaptersOpenRef:{current:false},sleepTimerPanelOpen:false,handleTvBack:()=>false,castPickerOpen:false,
  queueDrawerOpen:false,navOpen:false,mobileSearchOpen:false,mobileMenuOpen:false,videoFeedOpen:false,searchDropdownOpen:false,
  settingsDrillBackRef:{current:null},playlistsDrillBackRef:{current:null},exploreDrillBackRef:{current:null},mfyDrillBackRef:{current:null},
  station:'home',stationRef:{current:'home'},discoverTabRef:{current:'feed'},discoverDrillFromTabRef:{current:null},
  resolveDiscoverHardwareBack:()=>({handled:false}),setStation:c.setStation,
 });
 useAndroidBackNavigation(onBack);
 const props:MobileNowPlayingViewProps={
  open:parent,onClose:()=>setMobileNowPlayingOpen(false),embeddedQueueBackRef,profileName:'Fixture',
  title:active.title,artist:active.artist,album:active.album,albumArt:'',envelope:active,
  currentTimeSeconds:15,durationSeconds:120,isPlaying:true,shuffleOn:false,repeatMode:'none',
  onShuffleToggle:noop,onRepeatCycle:noop,onSkipBack:c.back,onSkipForward:c.next,onTogglePlay:c.play,
  onSeek:c.seek,onOpenLyrics:noop,onOpenCast:c.cast,onOpenQueue:c.openExternal,
  queueSheet:queueEligible?{playQueue:[music,book],queueIndex:0}:undefined,
  castState:{isActive:false,deviceName:null,deviceIp:null,deviceType:null,volume:50},playingFromLabel:'Fixture',audioState:'Playing',
 };
 return React.createElement(React.Fragment,{},
  React.createElement('button',{id:'reopen',onClick:()=>setParent(true)}),
  React.createElement('button',{id:'podcast',onClick:()=>setActive(podcast)}),
  React.createElement('button',{id:'remove-queue',onClick:()=>setQueueEligible(false)}),
  React.createElement('button',{id:'restore-queue',onClick:()=>setQueueEligible(true)}),
  React.createElement('output',{'data-parent':String(parent),'data-top':String(top)}),
  parent?React.createElement(MobileNowPlayingView,props):null);
}
const mount=async(c:Calls,extra:Partial<React.ComponentProps<typeof Boundary>>={})=>act(async()=>root.render(React.createElement(Boundary,{c,...extra})));
const click=(selector:string)=>act(()=>host.querySelector<HTMLButtonElement>(selector)!.click());
const affordance='[data-testid=mobile-up-next-affordance]';
const closeButton='.player-queue-sheet [aria-label="player.queueSheet.close"]';
const opened=()=>Boolean(host.querySelector('.player-queue-sheet--open'));
const parent=()=>host.querySelector('output')?.getAttribute('data-parent')==='true';
const back=()=>act(()=>native.back!());
const noCommands=(c:Calls)=>{for(const f of [c.play,c.next,c.back,c.seek,c.openExternal,c.setStation,c.cast])expect(f).not.toHaveBeenCalled();};
function point(el:Element,name:string,y:number){
 const e=new MouseEvent(name,{bubbles:true,cancelable:true,clientX:21,clientY:y,button:0});
 Object.defineProperties(e,{pointerId:{value:1},pointerType:{value:'touch'},isPrimary:{value:true}});el.dispatchEvent(e);
}
describe('mounted embedded queue with real shell Back callback and mocked native bridge',()=>{
 it.each([music,book])('first Back closes only queue; second closes parent; no transport, navigation or minimize ($envelopeId)',async(active)=>{
  const c=calls();await mount(c,{initialKind:active});const depth=overlayDepthFromState(window.history.state),len=window.history.length;
  await click(affordance);expect(opened()).toBe(true);
  expect(window.history.length).toBe(len);expect(overlayDepthFromState(window.history.state)).toBe(depth);
  back();expect(opened()).toBe(false);expect(parent()).toBe(true);expect(c.parentClose).not.toHaveBeenCalled();
  expect(window.history.length).toBe(len);expect(overlayDepthFromState(window.history.state)).toBe(depth);
  back();expect(parent()).toBe(false);expect(c.parentClose).toHaveBeenCalledOnce();
  expect(native.minimizeApp).not.toHaveBeenCalled();noCommands(c);
 });
 it('two native dispatches before React commit consume child then parent once; rapid reopening has no stale child',async()=>{
  const c=calls();await mount(c);await click(affordance);expect(opened()).toBe(true);
  act(()=>{native.back!();native.back!();});expect(parent()).toBe(false);expect(c.parentClose).toHaveBeenCalledOnce();
  await click('#reopen');expect(parent()).toBe(true);expect(opened()).toBe(false);
  await click(affordance);back();expect(parent()).toBe(true);expect(opened()).toBe(false);
  await click(affordance);expect(opened()).toBe(true);back();expect(opened()).toBe(false);expect(parent()).toBe(true);
  expect(native.minimizeApp).not.toHaveBeenCalled();noCommands(c);
 });
 it('existing higher priority overlay wins before embedded queue, then parent',async()=>{
  const c=calls();await mount(c,{priority:true});await click(affordance);
  back();expect(host.querySelector('output')?.getAttribute('data-top')).toBe('false');expect(c.overlay).toHaveBeenCalledOnce();
  expect(opened()).toBe(true);expect(parent()).toBe(true);
  back();expect(opened()).toBe(false);expect(parent()).toBe(true);back();expect(parent()).toBe(false);
  expect(native.minimizeApp).not.toHaveBeenCalled();noCommands(c);
 });
 it('existing close tap and downward swipe clear child ownership, next Back closes parent',async()=>{
  const c=calls();await mount(c);await click(affordance);await click(closeButton);expect(opened()).toBe(false);
  await click(affordance);const h=host.querySelector('[data-testid=player-queue-drag-handle]')!;
  act(()=>{point(h,'pointerdown',30);point(h,'pointermove',100);point(h,'pointerup',120);});
  expect(opened()).toBe(false);expect(parent()).toBe(true);back();expect(parent()).toBe(false);noCommands(c);
 });
 it('live eligibility loss discards child; queue return does not reopen it; podcast uses existing parent Back',async()=>{
  const c=calls();await mount(c);await click(affordance);await click('#remove-queue');expect(opened()).toBe(false);
  await click('#restore-queue');expect(opened()).toBe(false);await click(affordance);expect(opened()).toBe(true);
  await click('#podcast');expect(opened()).toBe(false);back();expect(parent()).toBe(false);
  expect(native.minimizeApp).not.toHaveBeenCalled();noCommands(c);
 });
 it('no embedded queue holds only existing parent Back, including browser popstate path',async()=>{
  const c=calls();await mount(c,{withQueue:false});back();expect(parent()).toBe(false);await click('#reopen');
  expect(parent()).toBe(true);act(()=>window.dispatchEvent(new PopStateEvent('popstate',{state:null})));
  expect(parent()).toBe(false);noCommands(c);expect(native.minimizeApp).not.toHaveBeenCalled();
 });
 it('still runs existing queue transport only when explicitly pressed',async()=>{
  const c=calls();await mount(c);await click(affordance);await click('.player-queue-bar-btn--play');expect(c.play).toHaveBeenCalledOnce();
  back();expect(parent()).toBe(true);expect(opened()).toBe(false);expect(c.play).toHaveBeenCalledOnce();
  expect(c.next).not.toHaveBeenCalled();expect(c.back).not.toHaveBeenCalled();expect(c.seek).not.toHaveBeenCalled();expect(native.minimizeApp).not.toHaveBeenCalled();
 });
});
