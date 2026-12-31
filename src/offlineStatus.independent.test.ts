/** @vitest-environment jsdom */
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
const ports=vi.hoisted(()=>({prefs:new Map<string,string>(),provider:vi.fn()}));
vi.mock('./prefsStorage',()=>({prefsGetItem:(k:string)=>ports.prefs.get(k)??null,prefsSetItem:(k:string,v:string)=>ports.prefs.set(k,v)}));
vi.mock('./tier34/client',()=>({tier34HealthStatus:ports.provider}));
vi.mock('./i18n',()=>({t:(k:string)=>k}));
import {setAirGap,setLanPartyMode} from './airGapMode';
import {useOfflineStatus,offlineBadgeLabel,searchBarPlaceholder, type OfflineStatusSnapshot} from './offlineStatus';
type H={ok:boolean;meilisearch?:boolean}
let pending:{ok:(h:H)=>void;fail:(e:Error)=>void}[],online=true;
let onlineProp:PropertyDescriptor|undefined;
let previousAct:unknown;
const handles:{close:()=>Promise<void>}[]=[];
async function mount(period=1000){
 const node=document.createElement('div');document.body.append(node);const root=createRoot(node);
 let current!:OfflineStatusSnapshot;let count=0;let closed=false;
 function View(){current=useOfflineStatus(period);count++;return React.createElement('span',{},offlineBadgeLabel(current)??'ready')}
 await act(async()=>root.render(React.createElement(View)));
 const view={state:()=>current,renders:()=>count,text:()=>node.textContent,close:async()=>{if(!closed){closed=true;await act(async()=>root.unmount());node.remove()}}};handles.push(view);return view;
}
async function gap(x:boolean){await act(async()=>setAirGap(x))}
async function network(x:boolean){await act(async()=>{online=x;window.dispatchEvent(new Event(x?'online':'offline'))})}
async function ticks(n:number){await act(async()=>vi.advanceTimersByTime(n))}
async function success(i:number,h:H){await act(async()=>pending[i].ok(h))}
async function fail(i:number){await act(async()=>pending[i].fail(new Error('fixture failure')))}
beforeEach(()=>{vi.useFakeTimers();ports.prefs.clear();pending=[];online=true;onlineProp=Object.getOwnPropertyDescriptor(navigator,'onLine');Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>online});previousAct=(globalThis as any).IS_REACT_ACT_ENVIRONMENT;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;ports.provider.mockReset();ports.provider.mockImplementation(()=>new Promise<H>((ok,fail)=>pending.push({ok,fail})));});
afterEach(async()=>{for(const h of handles.splice(0))await h.close();vi.useRealTimers();if(onlineProp)Object.defineProperty(navigator,'onLine',onlineProp);else delete (navigator as any).onLine;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=previousAct});
it('actual air-gap notifier makes healthy view immediately use locker, stale response cannot overwrite',async()=>{
 const v=await mount();await success(0,{ok:true,meilisearch:true});await ticks(1000);await gap(true);
 expect(v.state()).toEqual({browserOnline:true,airGap:true,tier34Ok:null,meilisearchOk:null});expect(v.text()).toBe('offline.badge.airGap');expect(searchBarPlaceholder(v.state(),undefined,true)).toBe('Search locker');
 await success(1,{ok:true,meilisearch:true});await network(false);await ticks(3000);
 expect(pending).toHaveLength(2);expect(v.state()).toEqual({browserOnline:false,airGap:true,tier34Ok:null,meilisearchOk:null})
});
it('three generations: two fulfilled obsolete requests cannot change prior settled state while newest pending',async()=>{
 const v=await mount();await success(0,{ok:true,meilisearch:true});await network(false);await ticks(1000);await network(true);
 await fail(2);await success(1,{ok:false});expect(v.state()).toEqual({browserOnline:true,airGap:false,tier34Ok:true,meilisearchOk:true});
 await fail(3);expect(v.state()).toEqual({browserOnline:true,airGap:false,tier34Ok:false,meilisearchOk:null});
});
it('exit gap then re-enter before new health resolves; only gap state remains',async()=>{
 const v=await mount();await gap(true);await gap(false);await network(false);await gap(true);
 expect(pending).toHaveLength(3);await fail(2);await success(1,{ok:true,meilisearch:true});await success(0,{ok:true,meilisearch:true});
 expect(v.state()).toEqual({browserOnline:false,airGap:true,tier34Ok:null,meilisearchOk:null});
});
it('actual LAN preset duplicate notification never calls provider while gap, including interval',async()=>{
 const v=await mount();await act(async()=>setLanPartyMode(true));await ticks(5000);await fail(0);
 expect(pending).toHaveLength(1);expect(v.state()).toEqual({browserOnline:true,airGap:true,tier34Ok:null,meilisearchOk:null});
});
it('unmount and fresh mount isolate request authority and old callbacks',async()=>{
 const a=await mount();await a.close();const renders=a.renders();const b=await mount();await fail(1);await success(0,{ok:true,meilisearch:true});
 expect(a.renders()).toBe(renders);expect(b.state().tier34Ok).toBe(false);await ticks(1000);expect(pending).toHaveLength(3);
});
it('concurrent views poll independently with request order and unmount',async()=>{
 const a=await mount(),b=await mount(2000);await network(false);await success(3,{ok:true,meilisearch:false});await fail(0);await success(2,{ok:false});await fail(1);
 expect(a.state()).toEqual({browserOnline:false,airGap:false,tier34Ok:false,meilisearchOk:null});
 expect(b.state()).toEqual({browserOnline:false,airGap:false,tier34Ok:true,meilisearchOk:false});
 await a.close();await ticks(2000);expect(pending).toHaveLength(5);await success(4,{ok:true,meilisearch:true});expect(b.state().meilisearchOk).toBe(true);
});
it('actual airgap initial mount and successive online events remain zero provider',async()=>{
 await gap(true);const v=await mount();await network(false);await network(true);await ticks(3000);expect(pending).toHaveLength(0);
 expect(v.state()).toEqual({browserOnline:true,airGap:true,tier34Ok:null,meilisearchOk:null})
});
