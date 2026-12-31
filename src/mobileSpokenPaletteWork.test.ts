// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import MobileNowPlayingView,{type MobileNowPlayingViewProps} from './components/MobileNowPlayingView';
import type {MediaEnvelope} from './sandboxLayer1';
import {clearCoverArtPaletteCache} from './coverColorExtract';
import {saveVinylDisplayMode} from './vinylDisplaySettings';
import {saveHeroDisplayMode} from './heroDisplaySettings';
import {saveVinylDiscColor,loadVinylDiscColor} from './vinylVisualSettings';

vi.mock('./i18n',()=>({useTranslation:()=>({t:(key:string)=>key})}));
vi.mock('./batterySaverSettings',()=>({loadBatterySaverEnabled:()=>false,subscribeBatterySaver:()=>()=>{}}));
vi.mock('./components/HomeIdleDiscovery',()=>({default:()=>null}));
vi.mock('./components/StemSlidersPanel',()=>({default:()=>null}));
vi.mock('./mobile/MobileHomeVinylSettingsSheet',()=>({default:()=>null}));
vi.mock('./components/PlayerQueueSheet',()=>({default:()=>null}));
// Exercise native-phone idle scheduling, with actual hook and palette extraction code.
vi.mock('./musicUniverse',async(importOriginal)=>({...await importOriginal<typeof import('./musicUniverse')>(),isNativePhoneShell:()=>true}));

const cover='data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48"><rect width="48" height="48" fill="red"/></svg>';
const env=(kind:'music'|'podcast'|'audiobook',art:string):MediaEnvelope=>({
 envelopeId:kind==='music'?'local:music':kind==='podcast'?'podcast:feed:episode':'audiobook:local-1',
 title:'Fixture title',artist:'Fixture artist',album:'Fixture album',url:'https://example.invalid/silence.wav',durationSeconds:120,provider:'https',transport:'element-src',sourceId:'fixture',artworkUrl:art||undefined
});
const noop=()=>{};
let host:HTMLDivElement,root:Root;
const loads:FixtureImage[]=[];
class FixtureImage{
 naturalWidth=48;naturalHeight=48;crossOrigin='';decoding='';onload:(()=>void)|null=null;onerror:(()=>void)|null=null;
 set src(_url:string){loads.push(this);}
}
const pixels=new Uint8ClampedArray(48*48*4);
for(let i=0;i<pixels.length;i+=4){pixels[i]=220;pixels[i+1]=30;pixels[i+2]=30;pixels[i+3]=255;}
const readPixels=vi.fn(()=>({data:pixels}));
const drawImage=vi.fn();
let onTogglePlay:ReturnType<typeof vi.fn>,onOpenQueue:ReturnType<typeof vi.fn>;
const makeProps=(kind:'music'|'podcast'|'audiobook',art:string,playing=true):MobileNowPlayingViewProps=>({
 open:true,onClose:noop,profileName:'Fixture',title:'Fixture title',artist:'Fixture artist',album:'Fixture album',albumArt:art,envelope:env(kind,art),currentTimeSeconds:15,durationSeconds:120,isPlaying:playing,shuffleOn:false,repeatMode:'none',onShuffleToggle:noop,onRepeatCycle:noop,onSkipBack:noop,onSkipForward:noop,onTogglePlay,onSeek:noop,onOpenLyrics:noop,onOpenCast:noop,onOpenQueue,castState:{isActive:false} as MobileNowPlayingViewProps['castState'],playingFromLabel:'Fixture',audioState:playing?'Playing':'Ready'
});
async function render(props:MobileNowPlayingViewProps){
 await act(async()=>root.render(React.createElement(MobileNowPlayingView,props)));
 await act(async()=>{await vi.advanceTimersByTimeAsync(25)});
 // Complete concurrent cold image load fixtures only after observing all scheduled reads.
 const pending=loads.filter(x=>x.onload!==null);
 await act(async()=>{for(const img of pending){const finish=img.onload;img.onload=null;finish?.();}await Promise.resolve()});
}
beforeEach(()=>{
 vi.useFakeTimers();
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
 vi.stubGlobal('Image',FixtureImage);
 vi.stubGlobal('requestIdleCallback',(fn:()=>void)=>setTimeout(fn,0));
 vi.stubGlobal('cancelIdleCallback',(id:ReturnType<typeof setTimeout>)=>clearTimeout(id));
 vi.stubGlobal('matchMedia',(query:string)=>({matches:false,media:query,addEventListener:noop,removeEventListener:noop,addListener:noop,removeListener:noop}));
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockImplementation(()=>({drawImage,getImageData:readPixels} as unknown as CanvasRenderingContext2D));
 localStorage.clear();sessionStorage.clear();clearCoverArtPaletteCache();
 loads.length=0;readPixels.mockClear();drawImage.mockClear();
 saveVinylDisplayMode('follow-art');saveHeroDisplayMode('vinyl-shades');
 onTogglePlay=vi.fn();onOpenQueue=vi.fn();
 host=document.createElement('div');host.className='shell-root';document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();clearCoverArtPaletteCache();vi.restoreAllMocks();vi.unstubAllGlobals();vi.useRealTimers();});
describe('Mobile now-playing palette work',()=>{
 for(const tone of ['day','auto'])for(const kind of ['podcast','audiobook'] as const)for(const art of [cover,'']){
  it(`${tone} ${kind} ${art?'cover':'no cover'} skips unused outer music palette`,async()=>{
   host.dataset.openVinyl=tone;
   await render(makeProps(kind,art));
   const outer=host.querySelector<HTMLElement>('.mobile-now-playing')!;
   const artwork=host.querySelector<HTMLElement>(`[data-testid=spoken-art-${kind}]`)!;
   expect(artwork).toBeTruthy();
   expect(artwork.querySelector('img')?.getAttribute('src')??'').toBe(art);
   expect(artwork.querySelector('.spoken-art-placeholder')!==null).toBe(!art);
   expect(outer.style.getPropertyValue('--universe-a')).toBe('');
   expect(outer.classList.contains('home-vinyl-universe--art-driven')).toBe(false);
   expect(host.querySelector('.vinyl-disc')).toBeNull();
   console.log('cold art work',tone,kind,Boolean(art),'image loads',loads.length,'pixel reads',readPixels.mock.calls.length);
   // Nested HomeHeroPlayer remains unchanged; at most its own sample is still made.
   expect(loads.length).toBe(art?1:0);
   expect(drawImage).toHaveBeenCalledTimes(art?1:0);
   expect(readPixels).toHaveBeenCalledTimes(art?1:0);
  });
 }
 for(const tone of ['day','auto']){
  it(`${tone} music retains cover sampling, colour change, rotation and controls`,async()=>{
   host.dataset.openVinyl=tone;
   const props=makeProps('music',cover);
   await render(props);
   const outer=host.querySelector<HTMLElement>('.mobile-now-playing')!;
   expect(loads.length).toBe(2);
   expect(readPixels).toHaveBeenCalledTimes(2);
   expect(outer.classList.contains('home-vinyl-universe--art-driven')).toBe(true);
   expect(outer.style.getPropertyValue('--universe-a')).not.toBe('');
   expect(host.querySelector('.vinyl-disc .vinyl-spin')).not.toBeNull();
   await act(async()=>{saveVinylDiscColor('#e23b4e');});
   expect(loadVinylDiscColor()).toBe('#e23b4e');
   expect(host.querySelector<HTMLElement>('.home-vinyl-disc')!.style.getPropertyValue('--vinyl-disc-tint')).toBe('#e23b4e');
   expect(readPixels).toHaveBeenCalledTimes(2);
   await act(async()=>host.querySelector<HTMLElement>('button[aria-label="player.queue"]')!.click());
   expect(onOpenQueue).toHaveBeenCalledTimes(1);
   await render({...props,isPlaying:false,audioState:'Ready'});
   expect(host.querySelector('.vinyl-disc .vinyl-spin-paused')).not.toBeNull();
   expect(readPixels).toHaveBeenCalledTimes(2);
  });
 }
});
