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
const track:MediaEnvelope={envelopeId:'audiobook:route-test',title:'Fixture',artist:'Fixture',url:'https://audio-ssl.fixture.invalid/silent.wav',durationSeconds:120,provider:'stream-cache',transport:'element-src',sourceId:'route-test'};
function Harness(){current=useAudioFSM();return null;}
beforeEach(async()=>{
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

describe('Native route owner safety under confirmed preferences and stop boundary',()=>{
 it('explicit disable keeps native pause owner until next Web source is stopped and confirmed',async()=>{
  await load();expect(calls('native_play_url')).toHaveLength(1);await pref('false');
  await act(async()=>current.pause());expect(calls('native_pause')).toHaveLength(1);expect(ipc.state).toBe('paused');
  ipc.events.length=0;
  await load(second);
  expect(calls('native_stop')).toHaveLength(1);
  const stop=ipc.events.indexOf('native_stop'),status=ipc.events.indexOf('native_playback_status',stop+1),web=ipc.events.indexOf('web_play');
  console.log('confirmed handoff order',ipc.events);
  expect(stop).toBeGreaterThanOrEqual(0);expect(status).toBeGreaterThan(stop);expect(web).toBeGreaterThan(status);
  expect(calls('native_play_url')).toHaveLength(1);
 });
 it('stop acknowledgement without stopped/idle status cannot admit Web or relinquish native pause',async()=>{
  await load();await pref('false');ipc.stopAck=false;
  const before=vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length;
  await load(second);
  expect(calls('native_stop')).toHaveLength(1);expect(ipc.state).toBe('playing');
  expect(vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length).toBe(before);
  expect(current.hasPlaybackIntent()).toBe(false);expect(current.state).toBe('Failed');
  await act(async()=>current.pause());expect(calls('native_pause')).toHaveLength(1);expect(ipc.state).toBe('paused');
 });
 it('enabling a preference during real Web playback does not redirect its pause',async()=>{
  await pref('false');await load();
  expect(calls('native_play_url')).toHaveLength(0);
  expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
  const before=vi.mocked(HTMLMediaElement.prototype.pause).mock.calls.length;
  await pref('true');await act(async()=>current.pause());
  expect(calls('native_pause')).toHaveLength(0);
  expect(vi.mocked(HTMLMediaElement.prototype.pause).mock.calls.length).toBeGreaterThan(before);
 });
 it('denied device preference cannot admit a new route or send backend settings',async()=>{
  await load();const undo=denyKey(device);
  try {
    expect(await shouldUseNativeAudiophile()).toBeNull();
    await act(async()=>{window.dispatchEvent(new Event('sandbox-settings-change'));await Promise.resolve();});
    const webBefore=vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length;
    await load(second);await syncAudiophileSettingsToBackend();
    expect(calls('native_play_url')).toHaveLength(1);
    expect(calls('set_audiophile_settings')).toHaveLength(0);
    expect(vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length).toBe(webBefore);
    expect(current.hasPlaybackIntent()).toBe(false);expect(current.state).toBe('Failed');
  } finally {undo();}
 });
 it('all confirmed settings may sync, genuine missing device differs from denied device/exclusive',async()=>{
  expect(readNativeAudiophilePrefsChecked()).toEqual({enabled:true,deviceId:'fixture-dac',exclusiveMode:true});
  await syncAudiophileSettingsToBackend();
  expect(calls('set_audiophile_settings')[0][1]).toEqual({settings:{enabled:true,deviceId:'fixture-dac',exclusiveMode:true}});
  localStorage.removeItem(device);await syncAudiophileSettingsToBackend();
  expect(calls('set_audiophile_settings')[1][1]).toEqual({settings:{enabled:true,deviceId:null,exclusiveMode:true}});
  const undo=denyKey('sandbox_audiophile_exclusive');
  try {expect(readNativeAudiophilePrefsChecked()).toBeNull();await syncAudiophileSettingsToBackend();expect(calls('set_audiophile_settings')).toHaveLength(2);}finally{undo();}
 });
 it('user stop keeps native route until a genuine stopped status; future explicit Web load waits',async()=>{
  await load();await pref('false');ipc.stopAck=false;
  await act(async()=>{current.stop();await Promise.resolve();});
  expect(calls('native_stop')).toHaveLength(1);expect(ipc.state).toBe('playing');
  const before=vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length;
  await load(second);expect(vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length).toBe(before);
  ipc.stopAck=true;await load(second);
  expect(ipc.state).toBe('stopped');expect(vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length).toBeGreaterThan(before);
 });
});
