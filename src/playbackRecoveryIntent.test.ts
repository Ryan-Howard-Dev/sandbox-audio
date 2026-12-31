/** @vitest-environment jsdom */
import React, {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {useAudioFSM,type UseAudioFSMResult,type MediaEnvelope} from './sandboxLayer1';
import {primeFailedHealIfRequested,primePlaybackIfRequested} from './play/playbackRecoveryIntent';
import {readFileSync} from 'node:fs';
import {beginPlayIntent,isPlayIntentCurrent} from './playIntent';
let current:UseAudioFSMResult;
let host:HTMLDivElement, root:Root;
const fixture:MediaEnvelope={envelopeId:'podcast:qa-feed:qa-episode',title:'A quiet opening',artist:'Quiet Field Notes',url:'http://127.0.0.1:53483/fixture/silence.wav',durationSeconds:30,provider:'stream-cache',transport:'element-src',sourceId:'qa-episode'};
const delayed:MediaEnvelope={...fixture,envelopeId:'audiobook:qa-atlas',url:'https://audio-ssl.fixture.invalid/silence.wav'};
const opts=(env:MediaEnvelope,token:number,autoPlay:boolean)=>({autoPlay,playToken:token,playEnvelopeId:env.envelopeId});
function Harness(){current=useAudioFSM();return null;}
beforeEach(async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 vi.spyOn(HTMLMediaElement.prototype,'play').mockImplementation(async()=>{});
 vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});
 vi.spyOn(HTMLMediaElement.prototype,'load').mockImplementation(()=>{});
 host=document.createElement('div');document.body.append(host);root=createRoot(host);
 await act(async()=>{root.render(React.createElement(Harness));});
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks();});
describe('paused failed restore recovery',()=>{
 it('actual audio FSM paused beginResolve+failResolve performs zero play or prime calls',async()=>{
  await act(async()=>{await current.beginResolve(fixture,{autoPlay:false});current.failResolve();});
  expect(current.state).toBe('Failed');expect(current.hasPlaybackIntent()).toBe(false);
  const prime=vi.fn(current.primePlaybackGesture),play=vi.fn(current.play);
  expect(await primeFailedHealIfRequested({hasPlaybackIntent:current.hasPlaybackIntent,primePlaybackGesture:prime,play})).toBe(false);
  expect(prime).not.toHaveBeenCalled();expect(play).not.toHaveBeenCalled();expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
 });
 it('actual requested playback failure retains genuine heal permission',async()=>{
  await act(async()=>{await current.beginResolve(fixture,{autoPlay:true});current.failResolve();});
  expect(current.state).toBe('Failed');expect(current.hasPlaybackIntent()).toBe(true);
  const prime=vi.fn(),play=vi.fn(async()=>{});
  expect(await primeFailedHealIfRequested({hasPlaybackIntent:current.hasPlaybackIntent,primePlaybackGesture:prime,play})).toBe(true);
  expect(prime).toHaveBeenCalledTimes(1);expect(play).toHaveBeenCalledTimes(1);
 });
 it('pause and stop withdraw the active intent',async()=>{
  await act(async()=>{await current.beginResolve(fixture,{autoPlay:true});current.pause();});
  expect(current.hasPlaybackIntent()).toBe(false);
  await act(async()=>{await current.beginResolve(fixture,{autoPlay:true});current.stop();});
  expect(current.hasPlaybackIntent()).toBe(false);
 });
 it('an explicit retry transitions a failed paused request back to user playback',async()=>{
  await act(async()=>{await current.beginResolve(fixture,{autoPlay:false});current.failResolve();});
  expect(current.hasPlaybackIntent()).toBe(false);
  const retry=beginPlayIntent(fixture.envelopeId);
  await act(async()=>{await current.beginResolve(fixture,opts(fixture,retry,true));current.failResolve();});
  expect(current.hasPlaybackIntent()).toBe(true);
 });
 it('a pause while healing is pending withdraws permission for subsequent re-resolution',async()=>{
  let allowed=true;const prime=vi.fn(),play=vi.fn(async()=>{allowed=false});
  expect(await primeFailedHealIfRequested({hasPlaybackIntent:()=>allowed,primePlaybackGesture:prime,play})).toBe(false);
  expect(prime).toHaveBeenCalledTimes(1);expect(play).toHaveBeenCalledTimes(1);
 });
 it('paused same-generation delayed attach prepares metadata but cannot restore autoplay',async()=>{
  const token=beginPlayIntent(delayed.envelopeId);
  await act(async()=>{await current.beginResolve(delayed,opts(delayed,token,true));});
  await act(async()=>{current.pause();});
  expect(isPlayIntentCurrent(token,delayed.envelopeId)).toBe(true);
  let loaded=false;
  await act(async()=>{loaded=await current.loadEnvelope(delayed,opts(delayed,token,true));});
  expect(loaded).toBe(true);
  expect(current.hasPlaybackIntent()).toBe(false);expect(current.state).not.toBe('Playing');
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
 });
 it('stop invalidates the delayed resolver and cannot accept stale envelope/state',async()=>{
  const token=beginPlayIntent(delayed.envelopeId);
  await act(async()=>{await current.beginResolve(delayed,opts(delayed,token,true));current.stop();});
  expect(isPlayIntentCurrent(token,delayed.envelopeId)).toBe(false);
  let loaded=true;
  await act(async()=>{loaded=await current.loadEnvelope(delayed,opts(delayed,token,true));});
  expect(loaded).toBe(false);expect(current.envelope).toBeNull();expect(current.state).toBe('Idle');
  expect(current.hasPlaybackIntent()).toBe(false);expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
 });
 it('fresh generation explicitly plays after a pause and stale older token stays rejected',async()=>{
  const old=beginPlayIntent(delayed.envelopeId);
  await act(async()=>{await current.beginResolve(delayed,opts(delayed,old,true));current.pause();});
  const fresh=beginPlayIntent(delayed.envelopeId);
  await act(async()=>{await current.beginResolve(delayed,opts(delayed,fresh,true));});
  let stale=true,accepted=false;
  await act(async()=>{stale=await current.loadEnvelope(delayed,opts(delayed,old,true));accepted=await current.loadEnvelope(delayed,opts(delayed,fresh,true));});
  expect(stale).toBe(false);expect(accepted).toBe(true);expect(current.hasPlaybackIntent()).toBe(true);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
 });
 it('internal cross-pillar stop preserves the newly admitted generation',async()=>{
  const token=beginPlayIntent(delayed.envelopeId);
  await act(async()=>{current.stop({preservePlayIntent:true});await current.beginResolve(delayed,opts(delayed,token,true));});
  expect(isPlayIntentCurrent(token,delayed.envelopeId)).toBe(true);expect(current.hasPlaybackIntent()).toBe(true);
 });
 it('paused Connecting state cannot trigger Android nudge or sheet-open playback primer',async()=>{
  const token=beginPlayIntent(delayed.envelopeId);
  await act(async()=>{await current.beginResolve(delayed,opts(delayed,token,false));await current.loadEnvelope(delayed,opts(delayed,token,false));});
  expect(['Ready','Connecting']).toContain(current.state);expect(current.hasPlaybackIntent()).toBe(false);
  const prime=vi.fn(),play=vi.fn(async()=>{});
  const transport={hasPlaybackIntent:current.hasPlaybackIntent,primePlaybackGesture:prime,play};
  expect(await primePlaybackIfRequested(transport,{userGesture:true})).toBe(false);
  expect(await primePlaybackIfRequested(transport)).toBe(false);
  expect(prime).not.toHaveBeenCalled();expect(play).not.toHaveBeenCalled();expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
 });
 it('active intent still admits both gated nudge/sheet primers',async()=>{
  const token=beginPlayIntent(delayed.envelopeId);
  await act(async()=>{await current.beginResolve(delayed,opts(delayed,token,true));});
  const prime=vi.fn(),play=vi.fn(async()=>{});
  const transport={hasPlaybackIntent:current.hasPlaybackIntent,primePlaybackGesture:prime,play};
  expect(await primePlaybackIfRequested(transport,{userGesture:true})).toBe(true);
  expect(await primePlaybackIfRequested(transport)).toBe(true);
  expect(prime).toHaveBeenCalledTimes(2);expect(play).toHaveBeenNthCalledWith(1,{userGesture:true});
 });
 it('production Failed effect gates its primer and explicit UI retry invokes resolver with autoPlay:true',()=>{
  const s=readFileSync(process.cwd()+'/src/sandboxLayer3.tsx','utf8');
  const failure=s.slice(s.indexOf("if (audio.state !== 'Failed' || !audio.envelope) return;"),s.indexOf('  /** Re-resolve when Exo hits end-of-stream'));
  expect(failure).toContain('if (!await primeFailedHealIfRequested(audio))');
  expect(failure).not.toContain('audio.primePlaybackGesture()');
  expect(failure).not.toContain('await audio.play()');
  expect(failure).toContain('!audio.hasPlaybackIntent()');
  expect(s).toContain("env && audio.state === 'Failed' && !audio.hasPlaybackIntent()");
  expect(s).toContain("handlePlayEnvelope(env, findHitCandidates(env), { autoPlay: true })");
  const nudge=s.slice(s.indexOf('  /** Android: one nudge per track'),s.indexOf('  const homeHasLoadedTrack'));
  expect(nudge).toContain("audio.state !== 'Connecting' || !audio.hasPlaybackIntent()");
  expect(nudge).toContain("!mobileNowPlayingOpen || !showMobileShell || !audio.hasPlaybackIntent()");
  expect(nudge).toContain('primePlaybackIfRequested(audio, { userGesture: true })');
  expect(nudge).toContain('primePlaybackIfRequested(audio)');
  expect(nudge).not.toContain('audio.primePlaybackGesture()');
 });
});
