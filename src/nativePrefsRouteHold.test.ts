// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {useAudioFSM,type UseAudioFSMResult,type MediaEnvelope} from './sandboxLayer1';
import {beginPlayIntent} from './playIntent';
import {syncAudiophileSettingsToBackend} from './nativeAudiophile';
import {loadAudiophileEnabled,loadAudiophileDeviceId} from './sandboxSettings';
const ipc=vi.hoisted(()=>({invoke:vi.fn(),state:'idle'}));
vi.mock('./castPlatform',async(importOriginal)=>({...await importOriginal<typeof import('./castPlatform')>(),getCastRuntime:()=> 'tauri'}));
vi.mock('@tauri-apps/api/core',()=>({invoke:ipc.invoke}));
const enabled='sandbox_audiophile_enabled',device='sandbox_audiophile_device_id';
let current:UseAudioFSMResult,root:Root,host:HTMLDivElement;
const track:MediaEnvelope={envelopeId:'audiobook:route-test',title:'Fixture',artist:'Fixture',url:'https://example.invalid/silent.wav',durationSeconds:120,provider:'stream-cache',transport:'element-src',sourceId:'route-test'};
function Harness(){current=useAudioFSM();return null;}
beforeEach(async()=>{
 vi.useFakeTimers();vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
 localStorage.clear();sessionStorage.clear();localStorage.setItem(enabled,'true');localStorage.setItem(device,'fixture-dac');
 ipc.state='idle';ipc.invoke.mockReset();ipc.invoke.mockImplementation(async(cmd:string)=>{
  if(cmd==='audiophile_platform_support')return {os:'windows',supported:true,exclusiveAvailable:false,message:'fixture'};
  if(cmd==='native_playback_status')return {state:ipc.state,positionSecs:0,durationSecs:120};
  if(cmd==='native_play_url')ipc.state='playing';if(cmd==='native_pause')ipc.state='paused';if(cmd==='native_stop')ipc.state='stopped';
 });
 vi.spyOn(HTMLMediaElement.prototype,'play').mockImplementation(async()=>{});
 vi.spyOn(HTMLMediaElement.prototype,'pause').mockImplementation(()=>{});
 vi.spyOn(HTMLMediaElement.prototype,'load').mockImplementation(()=>{});
 host=document.createElement('div');document.body.append(host);root=createRoot(host);
 await act(async()=>root.render(React.createElement(Harness)));
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();});
const calls=(cmd:string)=>ipc.invoke.mock.calls.filter(([c])=>c===cmd);
describe('native route unavailable persisted state HOLD, actual preference/bridge functions',()=>{
 it('active native output retains its pause route despite a denied preference read',async()=>{
  const token=beginPlayIntent(track.envelopeId);
  await act(async()=>{await current.beginResolve(track,{playToken:token,playEnvelopeId:track.envelopeId,autoPlay:true});await current.loadEnvelope(track,{playToken:token,playEnvelopeId:track.envelopeId,autoPlay:true});});
  expect(calls('native_play_url')).toHaveLength(1);
  await act(async()=>{await vi.advanceTimersByTimeAsync(600);});expect(current.state).toBe('Playing');
  const original=localStorage,get=original.getItem.bind(original);
  vi.stubGlobal('localStorage',{getItem:(k:string)=>{if(k===enabled)throw new DOMException('Temporary native preference unavailable','SecurityError');return get(k);},setItem:original.setItem.bind(original),removeItem:original.removeItem.bind(original),key:original.key.bind(original),clear:original.clear.bind(original),get length(){return original.length;}});
  try{
   expect(()=>localStorage.getItem(enabled)).toThrow();expect(loadAudiophileEnabled()).toBe(false);
   await act(async()=>{window.dispatchEvent(new Event('sandbox-settings-change'));await Promise.resolve();});
   await act(async()=>current.pause());
   console.log('active route pause calls',calls('native_pause').length,'mock native state',ipc.state,'stored intent',get(enabled));
   expect(get(enabled)).toBe('true');expect(calls('native_pause')).toHaveLength(1);expect(ipc.state).toBe('paused');
  }finally{vi.stubGlobal('localStorage',original);}
 });
 it.each([enabled,device])('denied %s read must not send invented settings to native backend',async key=>{
  const original=localStorage,get=original.getItem.bind(original);
  vi.stubGlobal('localStorage',{getItem:(k:string)=>{if(k===key)throw new DOMException('Temporary unavailable','SecurityError');return get(k);},setItem:original.setItem.bind(original),removeItem:original.removeItem.bind(original),key:original.key.bind(original),clear:original.clear.bind(original),get length(){return original.length;}});
  try{expect(()=>localStorage.getItem(key)).toThrow();if(key===enabled)expect(loadAudiophileEnabled()).toBe(false);else expect(loadAudiophileDeviceId()).toBeNull();await syncAudiophileSettingsToBackend().catch(()=>{});console.log('backend settings write',key,JSON.stringify(calls('set_audiophile_settings')));expect(calls('set_audiophile_settings')).toHaveLength(0);}
  finally{vi.stubGlobal('localStorage',original);}
 });
});
