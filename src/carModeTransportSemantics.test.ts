// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import CarModeView,{type CarModeViewProps} from './stations/CarModeView';
import type {SyncStatePayload} from './tier34/connectProtocol';
import {readFileSync} from 'node:fs';
let host:HTMLDivElement,root:Root;
const noop=()=>{};
const base:CarModeViewProps={title:'Synthetic audio',artist:'Synthetic creator',albumArt:'',state:'Ready',isPlaying:false,volume:.5,isMuted:false,connectRemote:false,transportEnvelopeId:'music-qa',onTogglePlay:noop,onSkipBack:noop,onSkipForward:noop,onSetVolume:noop,onToggleMute:noop,onExit:noop};
const remote=(id:string):SyncStatePayload=>({currentTrackId:id,currentTimeSeconds:20,durationSeconds:300,isPlaying:false,volume:.5,queueIndex:0,playQueue:[{identityId:id,envelopeId:id,title:'Synthetic remote audio',artist:'Synthetic remote creator'}]});
beforeEach(()=>{vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);host=document.createElement('div');document.body.append(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals();});
const render=async(props:Partial<CarModeViewProps>)=>{await act(async()=>root.render(React.createElement(CarModeView,{...base,...props})));};
async function assertTransport(speech:boolean, props:Partial<CarModeViewProps>){
 const back=vi.fn(),forward=vi.fn(),play=vi.fn();await render({...props,onSkipBack:back,onSkipForward:forward,onTogglePlay:play});
 const controls=host.querySelector('.car-mode-controls')!;
 const previous=controls.querySelector('button[aria-label="'+(speech?'Seek backward':'Previous track')+'"]') as HTMLButtonElement;
 const next=controls.querySelector('button[aria-label="'+(speech?'Seek forward':'Next track')+'"]') as HTMLButtonElement;
 expect(previous).not.toBeNull();expect(next).not.toBeNull();
 expect(previous.querySelector(speech?'svg.lucide-rotate-ccw':'svg.lucide-skip-back')).not.toBeNull();
 expect(next.querySelector(speech?'svg.lucide-rotate-cw':'svg.lucide-skip-forward')).not.toBeNull();
 expect(previous.classList.contains('car-mode-btn')).toBe(true);expect(next.classList.contains('car-mode-btn')).toBe(true);
 await act(async()=>{previous.click();next.click();});expect(back).toHaveBeenCalledTimes(1);expect(forward).toHaveBeenCalledTimes(1);expect(play).not.toHaveBeenCalled();
}
describe('car controls identify the actual playback action',()=>{
 it.each(['podcast','audiobook'] as const)('local %s is interval seek, not chapter/track jump',async mediaKind=>assertTransport(true,{mediaKind,transportEnvelopeId:mediaKind+':qa'}));
 it.each(['podcast:qa:ep','audiobook:qa','audiobook-catalog:qa'])('remote canonical %s remains seek, no claimed local interval',async id=>assertTransport(true,{mediaKind:'music',connectRemote:true,remoteMirror:remote(id)}));
 it('local music keeps original previous/next',async()=>assertTransport(false,{mediaKind:'music'}));
 it('remote music keeps original previous/next',async()=>assertTransport(false,{mediaKind:'music',connectRemote:true,remoteMirror:remote('music-qa')}));
 it('remote host current identity overrides stale queue index and local display kind',async()=>{const stale=remote('podcast:qa:episode');await assertTransport(false,{mediaKind:'podcast',connectRemote:true,remoteMirror:{...stale,currentTrackId:'music-qa'}});await assertTransport(true,{mediaKind:'music',connectRemote:true,remoteMirror:{...remote('music-qa'),currentTrackId:'audiobook:qa'}});});
 it('actual shell callbacks preserve interval seek, host command routing and large control sizing',()=>{
  const shell=readFileSync('src/sandboxLayer3.tsx','utf8');const css=readFileSync('src/index.css','utf8');
  expect(shell).toMatch(/const skipBack = useCallback\(\(\) => \{[\s\S]+?usesIntervalSeekTransport\(audio.envelope.envelopeId\)[\s\S]+?loadPodcastSeekIntervalSeconds\(\)[\s\S]+?audio.seek\(/);
  expect(shell).toMatch(/const skipForward = useCallback\(\(\) => \{[\s\S]+?usesIntervalSeekTransport\(audio.envelope.envelopeId\)[\s\S]+?loadPodcastSeekIntervalSeconds\(\)[\s\S]+?audio.seek\(/);
  expect(shell).toMatch(/case 'SKIP_NEXT':\s*skipForward\(\);/);expect(shell).toMatch(/case 'SKIP_PREV':\s*skipBack\(\);/);
  expect(css).toMatch(/\.car-mode-btn \{[^}]*min-width: 4\.5rem;[^}]*min-height: 4\.5rem;/s);
 });
});
