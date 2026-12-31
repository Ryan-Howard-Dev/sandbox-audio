// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {useAudioFSM,type UseAudioFSMResult,type MediaEnvelope} from './sandboxLayer1';
import {beginPlayIntent} from './playIntent';
import {syncAudiophileSettingsToBackend,shouldUseNativeAudiophile,readNativeAudiophilePrefsChecked} from './nativeAudiophile';
import {loadAudiophileEnabled,loadAudiophileDeviceId} from './sandboxSettings';
const ipc=vi.hoisted(()=>({invoke:vi.fn(),state:'idle',stopAck:true,events:[] as string[]}));
vi.mock('./castPlatform',async(importOriginal)=>({...await importOriginal<typeof import('./castPlatform')>(),getCastRuntime:()=> 'tauri'}));
vi.mock('@tauri-apps/api/core',()=>({invoke:ipc.invoke}));
const enabled='sandbox_audiophile_enabled',device='sandbox_audiophile_device_id';
let current:UseAudioFSMResult,root:Root,host:HTMLDivElement;
let elements:HTMLAudioElement[]=[];
const track:MediaEnvelope={envelopeId:'audiobook:route-test',title:'Fixture',artist:'Fixture',url:'https://audio-ssl.fixture.invalid/silent.wav',durationSeconds:120,provider:'stream-cache',transport:'element-src',sourceId:'route-test'};
function Harness(){current=useAudioFSM();return null;}
beforeEach(async()=>{
 elements=[];const RealAudio=window.Audio;vi.stubGlobal('Audio',function(src?:string){const e=new RealAudio(src);elements.push(e);return e;});
 vi.useFakeTimers();vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
 localStorage.clear();sessionStorage.clear();localStorage.setItem(enabled,'true');localStorage.setItem(device,'fixture-dac');
 ipc.state='idle';ipc.stopAck=true;ipc.events.length=0;ipc.invoke.mockReset();ipc.invoke.mockImplementation(async(cmd:string)=>{
  ipc.events.push(cmd);
  if(cmd==='audiophile_platform_support')return {os:'windows',supported:true,exclusiveAvailable:false,message:'fixture'};
  if(cmd==='native_playback_status')return {state:ipc.state,positionSecs:0,durationSecs:120};
  if(cmd==='native_play_url')ipc.state='playing';if(cmd==='native_pause')ipc.state='paused';if(cmd==='native_stop'&&ipc.stopAck)ipc.state='stopped';
 });
 vi.spyOn(HTMLMediaElement.prototype,'play').mockImplementation(async()=>{ipc.events.push('web_play');});
 vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});
 vi.spyOn(HTMLMediaElement.prototype,'load').mockImplementation(()=>{});
 host=document.createElement('div');document.body.append(host);root=createRoot(host);
 await act(async()=>root.render(React.createElement(Harness)));
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();});
const calls=(cmd:string)=>ipc.invoke.mock.calls.filter(([c])=>c===cmd);

const opts=(e:MediaEnvelope,token:number,autoPlay=true)=>({playToken:token,playEnvelopeId:e.envelopeId,autoPlay});
const second={...track,envelopeId:'audiobook:second',url:'https://audio-ssl.fixture.invalid/second.wav'};
async function load(e=track) {const token=beginPlayIntent(e.envelopeId);await act(async()=>{await current.beginResolve(e,opts(e,token));await current.loadEnvelope(e,opts(e,token));});return token;}
async function pref(value:string){localStorage.setItem(enabled,value);await act(async()=>{window.dispatchEvent(new Event('sandbox-settings-change'));await Promise.resolve();});}
function denyKey(key:string){const original=localStorage,get=original.getItem.bind(original);vi.stubGlobal('localStorage',{getItem:(k:string)=>{if(k===key)throw new DOMException('Fixture unavailable','SecurityError');return get(k);},setItem:original.setItem.bind(original),removeItem:original.removeItem.bind(original),key:original.key.bind(original),clear:original.clear.bind(original),get length(){return original.length;}});return ()=>vi.stubGlobal('localStorage',original);}

describe('independent deferred IPC authority',()=>{
 it('native stop acknowledgement with rejected status cannot admit Web',async()=>{
  await load();await pref('false');const orig=ipc.invoke.getMockImplementation()!;
  ipc.invoke.mockImplementation(async(cmd:string,...args:any[])=>{if(cmd==='native_playback_status')throw Error('status unavailable');return orig(cmd,...args)});
  await load(second);expect(calls('native_stop')).toHaveLength(1);expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();expect(current.state).toBe('Failed');
  await act(async()=>current.pause());expect(calls('native_pause')).toHaveLength(1);
 });
 it('delayed native start is followed by confirmed stop before newer Web load',async()=>{
  const orig=ipc.invoke.getMockImplementation()!;let release!:()=>void;let entered!:()=>void;const started=new Promise<void>(r=>entered=r);const delayed=new Promise<void>(r=>release=r);
  ipc.invoke.mockImplementation(async(cmd:string,...args:any[])=>{if(cmd==='native_play_url'){ipc.events.push(cmd);entered();await delayed;ipc.state='playing';return;}return orig(cmd,...args)});
  const tok=beginPlayIntent(track.envelopeId);let old!:Promise<boolean>;await act(async()=>{await current.beginResolve(track,opts(track,tok));old=current.loadEnvelope(track,opts(track,tok));await started;});
  await pref('false');const tok2=beginPlayIntent(second.envelopeId);let newer!:Promise<boolean>;await act(async()=>{await current.beginResolve(second,opts(second,tok2));newer=current.loadEnvelope(second,opts(second,tok2));await Promise.resolve();});
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();expect(calls('native_stop')).toHaveLength(0);
  await act(async()=>{release();await old;await newer});
  const stop=ipc.events.indexOf('native_stop'),status=ipc.events.indexOf('native_playback_status',stop+1),web=ipc.events.indexOf('web_play');expect(stop).toBeGreaterThan(ipc.events.indexOf('native_play_url'));expect(status).toBeGreaterThan(stop);expect(web).toBeGreaterThan(status);expect(current.envelope?.envelopeId).toBe(second.envelopeId);
 });
 it('unconfirmed cold native owner plus failed Web load cannot be bypassed by repeated Play',async()=>{
  await act(async()=>root.unmount());root=createRoot(host);localStorage.setItem(enabled,'false');ipc.state='playing';
  const orig=ipc.invoke.getMockImplementation()!;ipc.invoke.mockImplementation(async(cmd:string,...args:any[])=>{if(cmd==='native_playback_status'||cmd==='native_stop'){ipc.events.push(cmd);throw Error('unknown native owner');}return orig(cmd,...args)});
  await act(async()=>root.render(React.createElement(Harness)));await load(second);expect(current.state).toBe('Failed');expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  await act(async()=>{await current.play({userGesture:true});});await act(async()=>{await vi.advanceTimersByTimeAsync(1000);});await act(async()=>{await current.play({userGesture:true});});
  console.log('Cold unknown route',current.state,'web plays',vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length,'native',ipc.state);
  expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  // Restore stop/status authority and retry explicitly: first genuine Web play
  // must remain after confirmed stop, not a blanket block.
  ipc.invoke.mockImplementation(orig);await act(async()=>{await vi.advanceTimersByTimeAsync(1000);});
  await act(async()=>{await current.play({userGesture:true});});
  const stop=ipc.events.lastIndexOf('native_stop'),status=ipc.events.indexOf('native_playback_status',stop+1),web=ipc.events.indexOf('web_play');
  expect(status).toBeGreaterThan(stop);expect(web).toBeGreaterThan(status);expect(current.state).toBe('Playing');
 });
 it('stale canplay and priming cannot actuate unconfirmed desktop route',async()=>{
  await pref('false');await load();const old=elements[elements.length-1];expect(old).toBeDefined();
  const before=vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length;
  const undo=denyKey(device);try{
    const tok=beginPlayIntent(second.envelopeId);await act(async()=>{await current.beginResolve(second,opts(second,tok));});
    await act(async()=>old.dispatchEvent(new Event('canplay')));expect(current.state).toBe('Resolving');
    await act(async()=>{await current.loadEnvelope(second,opts(second,tok));});expect(current.state).toBe('Failed');
    await act(async()=>{current.primePlaybackGesture(second);old.dispatchEvent(new Event('canplay'));old.dispatchEvent(new Event('playing'));});
    expect(vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length).toBe(before);expect(current.state).toBe('Failed');
  }finally{undo();}
 });
 it('verified desktop Web owner remains playable despite changed preferences',async()=>{
   await pref('false');await load();await pref('true');await act(async()=>current.pause());const before=vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length;
   await act(async()=>{await vi.advanceTimersByTimeAsync(1000);await current.play({userGesture:true});});
   expect(vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length).toBeGreaterThan(before);expect(calls('native_play_url')).toHaveLength(0);
 });
 it('a deferred Web play completion from a revoked generation cannot mark denied successor Playing',async()=>{
   await pref('false');let release!:()=>void;const delayed=new Promise<void>(r=>release=r);vi.mocked(HTMLMediaElement.prototype.play).mockImplementationOnce(()=>delayed);
   await load();expect(current.state).toBe('Connecting');
   const undo=denyKey(device);try{await load(second);expect(current.state).toBe('Failed');await act(async()=>{release();await delayed;});expect(current.state).toBe('Failed');expect(current.envelope?.envelopeId).toBe(second.envelopeId);}finally{undo();}
 });

});
