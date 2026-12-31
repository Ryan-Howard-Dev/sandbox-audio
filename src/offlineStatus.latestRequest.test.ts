/** @vitest-environment jsdom */
import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
const h=vi.hoisted(()=>({gap:false,listeners:new Set<()=>void>(),health:vi.fn()}));
vi.mock('./airGapMode',()=>({isAirGapEnabled:()=>h.gap,subscribeAirGap:(fn:()=>void)=>{h.listeners.add(fn);return()=>h.listeners.delete(fn)}}));
vi.mock('./tier34/client',()=>({tier34HealthStatus:h.health}));
vi.mock('./i18n',()=>({t:(k:string)=>k}));
import {useOfflineStatus,pollOfflineStatus,type OfflineStatusSnapshot} from './offlineStatus';
type Health={ok:boolean;meilisearch?:boolean};
let pending:{resolve:(x:Health)=>void;reject:(err:Error)=>void}[];
let online=true;
let previousOnline:PropertyDescriptor|undefined;
let previousAct:unknown;
async function mount(ms=60_000){
 const host=document.createElement('div');document.body.append(host);
 const root=createRoot(host);let current!:OfflineStatusSnapshot;let renders=0;let closed=false;
 function View({period}:{period:number}){current=useOfflineStatus(period);renders++;return null;}
 await act(async()=>root.render(React.createElement(View,{period:ms})));
 return {get current(){return current},get renders(){return renders},
  rerender:async(period:number)=>act(async()=>root.render(React.createElement(View,{period}))),
  close:async()=>{if(!closed){closed=true;await act(async()=>root.unmount());host.remove();}}};
}
async function changeGap(value:boolean){await act(async()=>{h.gap=value;h.listeners.forEach(fn=>fn())})}
async function network(value:boolean){await act(async()=>{online=value;window.dispatchEvent(new Event(value?'online':'offline'))})}
async function resolveAt(i:number,value:Health){await act(async()=>pending[i].resolve(value))}
async function rejectAt(i:number){await act(async()=>pending[i].reject(new Error('fixture health failure')))}
beforeEach(()=>{
 previousAct=(globalThis as any).IS_REACT_ACT_ENVIRONMENT;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 previousOnline=Object.getOwnPropertyDescriptor(navigator,'onLine');Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>online});
 online=true;h.gap=false;h.listeners.clear();pending=[];h.health.mockReset();h.health.mockImplementation(()=>new Promise<Health>((resolve,reject)=>pending.push({resolve,reject})));
});
afterEach(()=>{vi.useRealTimers();h.listeners.clear();h.gap=false;if(previousOnline)Object.defineProperty(navigator,'onLine',previousOnline);else delete (navigator as any).onLine;(globalThis as any).IS_REACT_ACT_ENVIRONMENT=previousAct;});
describe('latest mounted connectivity observation wins',()=>{
 it('reverse order network health successes cannot restore obsolete browser state',async()=>{
  const v=await mount();try{await network(false);expect(pending).toHaveLength(2);
   await resolveAt(1,{ok:false});expect(v.current).toMatchObject({browserOnline:false,tier34Ok:false,meilisearchOk:null});
   await resolveAt(0,{ok:true,meilisearch:true});expect(v.current).toMatchObject({browserOnline:false,tier34Ok:false,meilisearchOk:null});}finally{await v.close()}
 });
 it('newer rejection remains authoritative over earlier success',async()=>{
  const v=await mount();try{await network(true);await rejectAt(1);expect(v.current.tier34Ok).toBe(false);
   await resolveAt(0,{ok:true,meilisearch:true});expect(v.current).toMatchObject({tier34Ok:false,meilisearchOk:null});}finally{await v.close()}
 });
 it('stale rejection cannot erase newer success',async()=>{
  const v=await mount();try{await network(true);await resolveAt(1,{ok:true,meilisearch:true});
   await rejectAt(0);expect(v.current).toMatchObject({tier34Ok:true,meilisearchOk:true});}finally{await v.close()}
 });
 it('enter gap invalidates pending rejection; interval and network events use zero provider',async()=>{
  vi.useFakeTimers();const v=await mount(1000);try{await changeGap(true);await rejectAt(0);
   expect(v.current).toMatchObject({airGap:true,tier34Ok:null,meilisearchOk:null});
   await act(async()=>vi.advanceTimersByTime(2000));await network(false);expect(h.health).toHaveBeenCalledTimes(1);
   expect(v.current).toMatchObject({airGap:true,browserOnline:false,tier34Ok:null,meilisearchOk:null});}finally{await v.close()}
 });
 it('exit gap creates new observation; pre-gap response must not replace it',async()=>{
  const v=await mount();try{await changeGap(true);await changeGap(false);expect(pending).toHaveLength(2);
   await resolveAt(1,{ok:true,meilisearch:false});await resolveAt(0,{ok:true,meilisearch:true});
   expect(v.current).toMatchObject({airGap:false,tier34Ok:true,meilisearchOk:false});}finally{await v.close()}
 });
 it('periodic refresh and network event respect initiation order',async()=>{
  vi.useFakeTimers();const v=await mount(1000);try{await act(async()=>vi.advanceTimersByTime(1000));await network(false);expect(pending).toHaveLength(3);
   await resolveAt(2,{ok:true,meilisearch:false});await resolveAt(1,{ok:true,meilisearch:true});await rejectAt(0);
   expect(v.current).toMatchObject({browserOnline:false,tier34Ok:true,meilisearchOk:false});}finally{await v.close()}
 });
 it('same-state observations still use latest request health, not completion order',async()=>{
  const v=await mount();try{await network(true);await resolveAt(1,{ok:true,meilisearch:false});await resolveAt(0,{ok:true,meilisearch:true});
   expect(v.current).toMatchObject({browserOnline:true,airGap:false,tier34Ok:true,meilisearchOk:false});}finally{await v.close()}
 });
 it('effect reconfiguration and unmount prevent earlier effect commit or listener leak',async()=>{
  vi.useFakeTimers();const v=await mount(1000);try{await v.rerender(2000);expect(pending).toHaveLength(2);expect(h.listeners.size).toBe(1);
   await resolveAt(1,{ok:true,meilisearch:false});await resolveAt(0,{ok:true,meilisearch:true});expect(v.current.meilisearchOk).toBe(false);
   await network(true);expect(pending).toHaveLength(3);await v.close();const renders=v.renders;
   await rejectAt(2);await act(async()=>vi.advanceTimersByTime(6000));await network(false);expect(h.health).toHaveBeenCalledTimes(3);expect(h.listeners.size).toBe(0);expect(v.renders).toBe(renders);}finally{await v.close()}
 });
 it('direct airgap poll and initially airgapped hook make no provider calls',async()=>{
  h.gap=true;expect(await pollOfflineStatus()).toMatchObject({airGap:true,tier34Ok:null,meilisearchOk:null});
  const v=await mount();try{expect(v.current).toMatchObject({airGap:true,tier34Ok:null,meilisearchOk:null});expect(h.health).not.toHaveBeenCalled();}finally{await v.close()}
 });
});
