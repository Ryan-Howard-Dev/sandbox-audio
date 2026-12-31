// @vitest-environment jsdom
import React,{act} from 'react';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import postcss from 'postcss';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import AudiobooksView from './AudiobooksView';
const scan=vi.hoisted(()=>({available:vi.fn(),permission:vi.fn(),scan:vi.fn()}));
vi.mock('../deviceMusicScan',()=>({isDeviceMusicScanAvailable:scan.available,checkDeviceMusicScanPermission:scan.permission,requestDeviceMusicScanPermission:scan.permission,scanDeviceAudiobooks:scan.scan}));
vi.mock('../audiobookMetadata',async(importOriginal)=>({...await importOriginal<typeof import('../audiobookMetadata')>(),enrichAudiobookList:async()=>new Map()}));
vi.mock('../audiobookDescription',()=>({fetchAudiobookDescription:async()=>null}));
vi.mock('../i18n',()=>({useTranslation:()=>({t:(key:string)=>key})}));
vi.mock('../components/audiobooks/DocumentShelf',async()=>{const React=await import('react');return{default:()=>React.createElement('p',{'data-route':'documents'})};});
vi.mock('../components/audiobooks/BookShelf',async()=>{const React=await import('react');return{default:()=>React.createElement('p',{'data-route':'ebooks'})};});
vi.mock('../components/audiobooks/AudiobookDiscoverPanel',async()=>{const React=await import('react');return{default:()=>React.createElement('p',{'data-route':'discover'})};});
vi.mock('../components/audiobooks/AudiobookAcquirePanel',async()=>{const React=await import('react');return{default:()=>React.createElement('p',{'data-route':'acquire'})};});
vi.mock('../components/LockerMoreMenu',async()=>{const React=await import('react');return{default:({actions}:{actions:Array<{id:string,onClick:()=>void}>})=>React.createElement('button',{'data-testid':'acquire-action',onClick:actions.find(a=>a.id==='acquire')?.onClick},'Menu Acquire')};});
const hit={id:'b1',contentUri:'content://test/book',title:'Chapter 1',artist:'Fixture Author',album:'Fixture Book',displayName:'Fixture Book.m4b',folder:'Audiobooks',path:'/Audiobooks/Fixture Book.m4b',size:99900000,durationMs:4800000,mimeType:'audio/m4b'};
let container:HTMLDivElement,root:Root;
const mainTabs=()=>Array.from(container.querySelectorAll<HTMLButtonElement>('.audiobooks-segment-bar [role=tab]'));
const groupTabs=()=>Array.from(container.querySelectorAll<HTMLButtonElement>('[aria-label="Group books by"] [role=tab]'));
const selected=(tabs:HTMLButtonElement[])=>tabs.filter(b=>b.getAttribute('aria-selected')==='true');
const tabbable=(tabs:HTMLButtonElement[])=>tabs.filter(b=>b.tabIndex===0);
async function click(el:HTMLElement){await act(async()=>el.click());}
async function press(el:HTMLElement,key:string,options:KeyboardEventInit={}){el.focus();let allowed=true;await act(async()=>{allowed=el.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options}));});return allowed;}
async function mount(){root=createRoot(container);await act(async()=>root.render(React.createElement(AudiobooksView,{onPlay:vi.fn()})));}
async function openLibrary(){await click(mainTabs()[0]!);}
beforeEach(()=>{vi.clearAllMocks();(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;container=document.createElement('div');document.body.append(container);scan.available.mockReturnValue(true);scan.permission.mockResolvedValue(true);scan.scan.mockResolvedValue([hit]);});
afterEach(async()=>{await act(async()=>root.unmount());container.remove();});

// Source-resolved contrast only on the opaque reduced-transparency reading plate.
function rules(path:string, el:Element, dark:boolean){
 const values:Record<string,string>={};
 postcss.parse(readFileSync(join(process.cwd(),path),'utf8')).walkRules(rule=>{
  if(rule.parent?.type==='atrule'){
   const q=rule.parent.params;
   if(!/^\(prefers-reduced-transparency:\s*reduce\)$/.test(q) && !(dark && q==='(prefers-color-scheme: dark)')) return;
  }
  try{if(!el.matches(rule.selector))return;}catch{return;}
  rule.walkDecls(d=>{values[d.prop]=d.value;});
 });
 return values;
}
function linear(hex:string){
 if(hex.startsWith('#'))return [1,3,5].map(x=>parseInt(hex.slice(x,x+2),16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);
 const raw=hex.match(/oklch\(([\d.]+)% ([\d.]+) ([\d.]+)\)/);
 if(!raw)throw Error('Unexpected colour '+hex);
 const L=Number(raw[1])/100,c=Number(raw[2]),h=Number(raw[3])*Math.PI/180;
 const a=c*Math.cos(h),b=c*Math.sin(h);
 const l=(L+.3963377774*a+.2158037573*b)**3,m=(L-.1055613458*a-.0638541728*b)**3,s=(L-.0894841775*a-1.291485548*b)**3;
 return [4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s].map(x=>Math.min(1,Math.max(0,x)));
}
function contrast(a:string,b:string){
 const lum=(x:string)=>linear(x).reduce((acc,v,i)=>acc+v*[.2126,.7152,.0722][i]!,0);
 return (Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
}
describe('Reading Room scan-error contrast',()=>{
 it.each([['day',false],['auto',true]] as const)('%s error meets 4.5:1 on opaque plate',async(tone,dark)=>{
  container.className='shell-root';container.dataset.openVinyl=tone;
  scan.scan.mockRejectedValue(new Error('Fixture disk read failed'));
  await mount();await openLibrary();
  const alert=container.querySelector<HTMLElement>('[role=alert]')!;
  expect(alert.textContent).toBe('Fixture disk read failed');
  expect(alert.parentElement?.querySelector('button')?.textContent).toBe('audiobooks.scan');
  expect(alert.classList.contains('text-red-400')).toBe(true);
  const room=alert.closest('.reading-room')!;
  const roomRules=rules('src/stations/AudiobookReadingRoom.css',room,dark);
  expect(roomRules.background).toBe('var(--read-glass)');
  expect(roomRules['--read-glass']).toBe('var(--ov-room-solid,#d6e1d9)');
  expect(rules('src/stations/AudiobookReadingRoom.css',alert.parentElement!,dark).background).toBe('none');
  const plate=rules('src/styles/openVinylShared.css',container,dark)['--ov-room-solid']!;
  expect(plate).toMatch(/^#[0-9a-f]{6}$/);
  const actual=rules('src/stations/AudiobookReadingRoom.css',alert,dark).color;
  const fallback=readFileSync(join(process.cwd(),'node_modules/tailwindcss/theme.css'),'utf8').match(/--color-red-400:\s*([^;]+);/)![1]!;
  const fore=actual||fallback;
  const ratio=contrast(fore,plate);
  console.log('actual source contrast',tone,fore,plate,ratio.toFixed(3));
  expect(ratio).toBeGreaterThanOrEqual(4.5);
 });
});
