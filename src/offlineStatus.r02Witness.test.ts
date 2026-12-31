/** @vitest-environment jsdom */
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {vi,it,expect} from 'vitest';
const h=vi.hoisted(()=>({gap:false,listeners:new Set<()=>void>(),health:vi.fn()}));
vi.mock('./airGapMode',()=>({isAirGapEnabled:()=>h.gap,subscribeAirGap:(fn:()=>void)=>{h.listeners.add(fn);return()=>h.listeners.delete(fn)}}));
vi.mock('./tier34/client',()=>({tier34HealthStatus:h.health}));
vi.mock('./i18n',()=>({t:(k:string)=>k}));
import {useOfflineStatus,pollOfflineStatus} from './offlineStatus';
it('air-gap poll performs zero provider calls',async()=>{
 h.gap=true;h.health.mockClear();expect(await pollOfflineStatus()).toMatchObject({airGap:true,tier34Ok:null,meilisearchOk:null});expect(h.health).not.toHaveBeenCalled();h.gap=false;
});
it('delayed connected result cannot overwrite a newer air-gap state',async()=>{
 (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
 h.gap=false;h.health.mockReset();let complete:(x:any)=>void=()=>{};
 h.health.mockImplementation(()=>new Promise(r=>complete=r));
 const host=document.createElement('div');document.body.append(host);const root=createRoot(host);
 let current:any;const View=()=>{current=useOfflineStatus(60_000);return null};
 try{
  await act(async()=>root.render(React.createElement(View)));
  expect(h.health).toHaveBeenCalledOnce();
  await act(async()=>{h.gap=true;h.listeners.forEach(x=>x())});
  expect(current).toMatchObject({airGap:true,tier34Ok:null,meilisearchOk:null});
  await act(async()=>complete({ok:true,meilisearch:true}));
  expect(current).toMatchObject({airGap:true,tier34Ok:null,meilisearchOk:null});
 }finally{await act(async()=>root.unmount());host.remove();h.gap=false}
});
