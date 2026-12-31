/** @vitest-environment jsdom */
import React, {act} from 'react';
import {createRoot, type Root} from 'react-dom/client';
import {beforeEach,afterEach,it,expect,vi} from 'vitest';
import type {MediaEnvelope} from './sandboxLayer1';
vi.mock('./i18n',()=>({useTranslation:()=>({t:(s:string)=>s})}));
vi.mock('./hooks/useDismissableOverlay',()=>({useDismissableOverlay:()=>{}}));
vi.mock('./displaySanitize',()=>({proxiedArtworkUrl:(url?:string)=>url}));
vi.mock('./components/PlayerArtistLink',()=>({default:()=>null}));
vi.mock('./components/discovery/WhyPickedPanel',()=>({default:()=>null}));
vi.mock('./components/SovereignUpNextPanel',()=>({default:()=>null}));
import QueueDrawer from './components/QueueDrawer';
const make=(i:number):MediaEnvelope=>({envelopeId:'fixture-'+i,title:'Track '+i,artist:'Fixture',durationSeconds:80,provider:'local-vault',transport:'element-src',sourceId:'fixture-'+i,url:'',artworkUrl:undefined});
const tracked=(n:number)=>{const entries=Object.freeze(Array.from({length:n},(_,i)=>Object.freeze(make(i)))) as unknown as MediaEnvelope[];let reads=0;const queue=new Proxy(entries,{get(target,key,receiver){if(typeof key==='string'&&/^\d+$/.test(key))reads++;return Reflect.get(target,key,receiver)}});return{queue,entries,get reads(){return reads},reset(){reads=0}}};
let host:HTMLDivElement,root:Root;
const noop=()=>{};const recentHistory: React.ComponentProps<typeof QueueDrawer>['recentHistory']=[];
const callbacks=()=>({onRemove:vi.fn(),onReorderUpNext:vi.fn(),onClear:vi.fn(),onSaveAsPlaylist:vi.fn()});
const mount=async(props:Partial<React.ComponentProps<typeof QueueDrawer>> & Pick<React.ComponentProps<typeof QueueDrawer>,'playQueue'>)=>{await act(async()=>root.render(React.createElement(QueueDrawer,{open:false,onClose:()=>{},queueIndex:0,activeEnvelope:null,hasActivePlayback:true,recentHistory,onRemove:noop,onReorderUpNext:noop,onClear:noop,onSaveAsPlaylist:noop,...props})))};
beforeEach(()=>{(globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;host=document.createElement('div');document.body.append(host);root=createRoot(host)});
afterEach(async()=>{await act(async()=>root.unmount());host.remove()});

const moveButton=(i:number,d:number)=>host.querySelector<HTMLButtonElement>(`button[data-queue-move-index="${i}"][data-queue-move-direction="${d}"]`)!;
const upRows=()=>Array.from(host.querySelectorAll<HTMLDivElement>('li .queue-drawer-row[draggable="true"]'));
const data=()=>{const m=new Map<string,string>();return{effectAllowed:'',setData:(k:string,v:string)=>m.set(k,v),getData:(k:string)=>m.get(k)??''}};
const drag=(target:Element,type:string,transfer:ReturnType<typeof data>)=>{const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperty(e,'dataTransfer',{value:transfer});target.dispatchEvent(e)};
it('unrendered append cannot dispatch old relative move or steal focus',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();
 await mount({open:true,playQueue:items,activeEnvelope:a,...cb});const btn=moveButton(1,-1);btn.focus();
 items.push(make(3));await act(async()=>btn.click());expect(cb.onReorderUpNext).not.toHaveBeenCalled();expect(document.activeElement).toBe(btn);
});
it('same envelope ID but replaced object invalidates stale action suffix',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();
 await mount({open:true,playQueue:items,activeEnvelope:a,...cb});const btn=moveButton(1,-1);
 items[2]={...c};await act(async()=>btn.click());expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
it('unrendered removal invalidates stale action',async()=>{
 const a=make(0),b=make(1),c=make(2),d=make(3),items=[a,b,c,d],cb=callbacks();
 await mount({open:true,playQueue:items,activeEnvelope:a,...cb});const btn=moveButton(1,-1);
 items.splice(1,1);await act(async()=>btn.click());expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
it('valid current replacement and duplicate ID references dispatch correct new relative move',async()=>{
 const a=make(0),b=make(1),b2={...b,title:'Distinct same ID'},c=make(2),items=[a,b,b2,c],cb=callbacks();
 await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const replaced=[a,c,b2,b];await mount({open:true,playQueue:replaced,activeEnvelope:a,...cb});
 const btn=moveButton(2,-1);expect(btn.closest('.queue-drawer-row')?.textContent).toContain('Track 1');await act(async()=>btn.click());expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(2,1);
});
it('current track advance removes old occurrence control and new suffix valid dispatch',async()=>{
 const a=make(0),b=make(1),c=make(2),d=make(3),items=[a,b,c,d],cb=callbacks();
 await mount({open:true,playQueue:items,activeEnvelope:a,...cb});const old=moveButton(0,1);
 await mount({open:true,playQueue:items,queueIndex:1,activeEnvelope:b,...cb});
 expect(old.isConnected).toBe(false);await act(async()=>old.click());expect(cb.onReorderUpNext).not.toHaveBeenCalled();
 await act(async()=>moveButton(1,-1).click());expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);
});
it('foreign current removes all controls and detached old click inert',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});const old=moveButton(1,-1);
 await mount({open:true,playQueue:items,activeEnvelope:make(99),...cb});expect(old.isConnected).toBe(false);await act(async()=>old.click());expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
it('stable queue valid drag dispatches exact relative indices',async()=>{
 const a=make(0),b=make(1),c=make(2),d=make(3),items=[a,b,c,d],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const t=data(),r=upRows();expect(r).toHaveLength(3);await act(async()=>{drag(r[1],'dragstart',t);drag(r[0],'drop',t)});expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);
});
it('unrendered suffix change blocks drag dispatch',async()=>{
 const a=make(0),b=make(1),c=make(2),d=make(3),items=[a,b,c,d],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const t=data(),r=upRows();await act(async()=>drag(r[1],'dragstart',t));[items[1],items[2]]=[items[2],items[1]];
 await act(async()=>drag(r[0],'drop',t));expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
it('HOLD stale drag index across immutable replacement must not move another occurrence',async()=>{
 const a=make(0),b=make(1),c=make(2),d=make(3),items=[a,b,c,d],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const t=data();await act(async()=>drag(upRows()[1],'dragstart',t));await mount({open:true,playQueue:[a,c,d,b],activeEnvelope:a,...cb});
 await act(async()=>drag(upRows()[0],'drop',t));console.log('REPLACED_DRAG_CALLS',JSON.stringify(cb.onReorderUpNext.mock.calls));expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
it('HOLD stale drag index across genuine current advance must not move wrong occurrence',async()=>{
 const a=make(0),b=make(1),c=make(2),d=make(3),items=[a,b,c,d],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const t=data();await act(async()=>drag(upRows()[1],'dragstart',t));await mount({open:true,playQueue:items,queueIndex:1,activeEnvelope:b,...cb});
 await act(async()=>drag(upRows()[0],'drop',t));console.log('ADVANCED_DRAG_CALLS',JSON.stringify(cb.onReorderUpNext.mock.calls));expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
