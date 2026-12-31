/** @vitest-environment jsdom */
import React, { act, useEffect, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({
  back: undefined as (()=>void)|undefined,
  minimizeApp: vi.fn(async()=>{}),
  remove: vi.fn(async()=>{}),
}));
vi.mock('@capacitor/app',()=>({App:{
  addListener: vi.fn(async(name:string,fn:()=>void)=>{if(name!=='backButton')throw Error(name); native.back=fn;return {remove:native.remove};}),
  minimizeApp:native.minimizeApp,
}}));
vi.mock('./platformEnv',()=>({isAndroid:()=>true}));
vi.mock('./tvDetection',()=>({detectTVPlatform:()=>true}));
vi.mock('./displaySanitize',()=>({proxiedArtworkUrl:(value:string)=>value}));
vi.mock('./heroDisplaySettings',()=>({applyHeroDisplayFromSettingsEvent:vi.fn(),loadHeroDisplayMode:()=> 'vinyl',resolveHeroShowShades:()=>false}));
vi.mock('./hooks/useTrackUniverseStyle',()=>({useTrackUniverseStyle:()=>({universeStyle:{},isArtDriven:false,isMonochrome:false})}));
vi.mock('./vinylVisualSettings',()=>({useVinylVisualStyle:()=>({cssVars:{},vinylClass:''})}));
vi.mock('./components/VinylHero',()=>({default:()=>React.createElement('span')}));
import { useAndroidBackNavigation } from './hooks/useAndroidBackNavigation';
import TVHomeView from './stations/TVHomeView';
import TVPlaybackView from './stations/TVPlaybackView';

const shell = readFileSync(process.cwd()+'/src/sandboxLayer3.tsx','utf8');
const ast = ts.createSourceFile('sandboxLayer3.tsx',shell,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
function variableCallback(name:string, optional=false): ts.ArrowFunction|undefined {
 let result:ts.ArrowFunction|undefined;
 function walk(n:ts.Node){
  if(ts.isVariableDeclaration(n) && n.name.getText(ast)===name && n.initializer && ts.isCallExpression(n.initializer)){
   const arg=n.initializer.arguments[0];if(ts.isArrowFunction(arg))result=arg;
  }
  ts.forEachChild(n,walk);
 }
 walk(ast);if(!optional && !result)throw Error('missing '+name);return result;
}
function keyboardCallback():ts.ArrowFunction {
 let result:ts.ArrowFunction|undefined;
 function walk(n:ts.Node){
  if(ts.isCallExpression(n)&&n.expression.getText(ast)==='useEffect'){
   const arg=n.arguments[0];if(arg&&ts.isArrowFunction(arg)&&arg.getText(ast).includes("window.addEventListener('keydown', onTvBack, true)"))result=arg;
  }ts.forEachChild(n,walk);
 }walk(ast);if(!result)throw Error('missing real key listener');return result;
}
function actualCallback(node:ts.ArrowFunction,scope:Record<string,unknown>):()=>any {
 const text=ts.transpileModule('const callback='+node.getText(ast)+';', {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
 return new Function(...Object.keys(scope),text+'\nreturn callback;')(...Object.values(scope));
}
const shellBack=variableCallback('handleShellBack')!;
const tvBack=variableCallback('handleTvBack',true);
const keyboard=keyboardCallback();
let root:Root,host:HTMLDivElement;
beforeEach(()=>{(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.append(host);root=createRoot(host);native.back=undefined;native.minimizeApp.mockClear();native.remove.mockClear();});
afterEach(()=>{act(()=>root.unmount());host.remove();});
type TvState={queue:boolean,cast:boolean,nav:boolean,screen:'home'|'playback'};
const initial={queue:false,cast:false,nav:false,screen:'home'} as const;
function MockBoundary({start,isTV=true,onPlaybackCommand}:{start:TvState,isTV?:boolean,onPlaybackCommand:()=>void}){
 const [state,set]=useState(start);
 const update=(p:Partial<TvState>)=>set(s=>({...s,...p}));
 // Actual shell callback AST, actual hook, mocked state/setters only; no audio/IPC.
 const scope:Record<string,unknown>={
  isTV,tvQueueOpen:state.queue,castPickerOpen:state.cast,navOpen:state.nav,station:'home',tvScreen:state.screen,
  setTvQueueOpen:(queue:boolean)=>update({queue}),setCastPickerOpen:(cast:boolean)=>update({cast}),setNavOpen:(nav:boolean)=>update({nav}),setTvScreen:(screen:'home'|'playback')=>update({screen}),
  playerAddToPlaylistOpen:false,mixRadioSaveOpen:false,lyricsDrawerOpen:false,mobileNowPlayingOpenRef:{current:false},isNowPlayingSheetDomOpen:()=>false,
  podcastChaptersOpenRef:{current:false},sleepTimerPanelOpen:false,queueDrawerOpen:false,mobileSearchOpen:false,mobileMenuOpen:false,videoFeedOpen:false,searchDropdownOpen:false,
  settingsDrillBackRef:{current:null},playlistsDrillBackRef:{current:null},exploreDrillBackRef:{current:null},mfyDrillBackRef:{current:null},
  stationRef:{current:'home'},discoverTabRef:{current:'feed'},discoverDrillFromTabRef:{current:null},
  resolveDiscoverHardwareBack:()=>({handled:false}),closeSandboxOverlay:(f:()=>void)=>f(),
  onPlaybackCommand,
 };
 if(tvBack)scope.handleTvBack=actualCallback(tvBack,scope);
 const onBack=actualCallback(shellBack,scope);
 useAndroidBackNavigation(onBack);
 useEffect(()=>actualCallback(keyboard,scope)(),[state,isTV]);
 return React.createElement('output',{'data-state':JSON.stringify(state)});
}
const read=()=>JSON.parse(host.querySelector('output')!.dataset.state!) as TvState;
const back=()=>act(()=>native.back!());
const key=(k:string)=>{const e=new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true});act(()=>window.dispatchEvent(e));return e;};
const mountBoundary=async(start:TvState,isTV=true)=>{const play=vi.fn();await act(async()=>root.render(React.createElement(MockBoundary,{start,isTV,onPlaybackCommand:play})));return play;};
describe('exact shell Android Back callback via mounted Capacitor bridge',()=>{
 it('hardware Back closes TV queue then playback, only Home minimizes, no playback command',async()=>{
  const play=await mountBoundary({...initial,queue:true,screen:'playback'});
  back();expect(read()).toEqual({...initial,screen:'playback'});expect(native.minimizeApp).not.toHaveBeenCalled();
  back();expect(read()).toEqual(initial);expect(native.minimizeApp).not.toHaveBeenCalled();
  back();expect(native.minimizeApp).toHaveBeenCalledTimes(1);expect(play).not.toHaveBeenCalled();
 });
 it('keyboard and native routes agree on queue/cast/nav/playback priority',async()=>{
  const play=await mountBoundary({queue:true,cast:true,nav:true,screen:'playback'});
  expect(key('Escape').defaultPrevented).toBe(true);expect(read().queue).toBe(false);
  back();expect(read().cast).toBe(false);expect(read().nav).toBe(true);
  expect(key('Back').defaultPrevented).toBe(true);expect(read().nav).toBe(false);
  back();expect(read().screen).toBe('home');expect(native.minimizeApp).not.toHaveBeenCalled();expect(play).not.toHaveBeenCalled();
 });
 it('non-TV native Home and unhandled keyboard retain existing policy',async()=>{
  await mountBoundary(initial,false);expect(key('Escape').defaultPrevented).toBe(false);back();expect(native.minimizeApp).toHaveBeenCalledTimes(1);
 });
});
const homeProps={continueListening:[{id:'a',title:'A',subtitle:'one'},{id:'b',title:'B',subtitle:'two'}],recentlyAdded:[],playlists:[],collections:[],onSelect:vi.fn(),onOpenPlayback:vi.fn(),nowPlaying:{id:'current',title:'Track',subtitle:'artist'}};
const playerProps={title:'Track',artist:'artist',albumArt:'',state:'Ready' as const,isPlaying:false,currentTimeSeconds:10,durationSeconds:60,shuffleOn:false,repeatMode:'none' as const,queueCount:1,castActive:false,onTogglePlay:vi.fn(),onSkipBack:vi.fn(),onSkipForward:vi.fn(),onShuffleToggle:vi.fn(),onRepeatCycle:vi.fn(),onSeek:vi.fn(),onOpenQueue:vi.fn(),onOpenCast:vi.fn(),onBack:vi.fn()};
const mount=(node:React.ReactNode)=>act(()=>root.render(node));
describe('TV Home focus after real playback view unmount',()=>{
 it('restores exact row/card instead of always first card; missing card falls back',()=>{
  mount(React.createElement(TVHomeView,homeProps));const b=host.querySelector<HTMLButtonElement>('[data-id="b"]')!;b.focus();
  mount(React.createElement(TVPlaybackView,playerProps));expect(document.activeElement?.getAttribute('aria-label')).toBe('Play');
  mount(React.createElement(TVHomeView,{...homeProps,returnFocus:{kind:'card',row:'continue',id:'b'}} as any));expect(document.activeElement?.getAttribute('data-id')).toBe('b');
  mount(React.createElement(TVPlaybackView,playerProps));mount(React.createElement(TVHomeView,{...homeProps,returnFocus:{kind:'card',row:'continue',id:'gone'}} as any));expect(document.activeElement?.getAttribute('data-id')).toBe('a');
  expect(playerProps.onTogglePlay).not.toHaveBeenCalled();
 });
 it('restores Now Playing opener, not the first card',()=>{
  mount(React.createElement(TVHomeView,homeProps));host.querySelector<HTMLButtonElement>('.tv-now-playing-pill')!.focus();
  mount(React.createElement(TVPlaybackView,playerProps));mount(React.createElement(TVHomeView,{...homeProps,returnFocus:{kind:'now-playing'}} as any));
  expect(document.activeElement).toBe(host.querySelector('.tv-now-playing-pill'));expect(playerProps.onTogglePlay).not.toHaveBeenCalled();
 });
});
