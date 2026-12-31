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

it('stable queue unrelated renders preserve valid originating drag',async()=>{
 const a=make(0),b=make(1),c=make(2),d=make(3),items=[a,b,c,d],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const t=data();await act(async()=>drag(upRows()[1],'dragstart',t));await mount({open:true,playQueue:items,activeEnvelope:a,...cb,onClose:()=>{}});
 await act(async()=>drag(upRows()[0],'drop',t));expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);
});
it('one drag cannot authorize duplicate drop',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const t=data(),r=upRows();await act(async()=>{drag(r[1],'dragstart',t);drag(r[0],'drop',t);drag(r[0],'drop',t)});
 expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);
});
it('external positional text never grants drag authority',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const t=data();t.setData('text/plain','1');await act(async()=>drag(upRows()[0],'drop',t));expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
it('dragend retires authority before any late drop',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const t=data(),r=upRows();await act(async()=>{drag(r[1],'dragstart',t);drag(r[1],'dragend',t);drag(r[0],'drop',t)});
 expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
it('closing and reopening drawer cannot revive old drag',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const t=data();await act(async()=>drag(upRows()[1],'dragstart',t));await mount({open:false,playQueue:items,activeEnvelope:a,...cb});await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 await act(async()=>drag(upRows()[0],'drop',t));expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
it('observed queue A to B to A still revokes original drag',async()=>{
 const a=make(0),b=make(1),c=make(2),d=make(3),items=[a,b,c,d],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const t=data();await act(async()=>drag(upRows()[1],'dragstart',t));await mount({open:true,playQueue:[a,c,d,b],activeEnvelope:a,...cb});await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 await act(async()=>drag(upRows()[0],'drop',t));expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
it('tampered index cannot replace the current source occurrence',async()=>{
 const a=make(0),b=make(1),c=make(2),d=make(3),items=[a,b,c,d],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const t=data();await act(async()=>drag(upRows()[1],'dragstart',t));t.setData('text/plain','2');await act(async()=>drag(upRows()[0],'drop',t));expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
it('old transfer cannot reuse newer drag token, subsequent keyboard move unaffected',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const old=data(),fresh=data(),r=upRows();await act(async()=>{drag(r[1],'dragstart',old);drag(r[1],'dragend',old);drag(r[1],'dragstart',fresh);drag(r[0],'drop',old)});
 expect(cb.onReorderUpNext).not.toHaveBeenCalled();const btn=moveButton(1,-1);btn.focus();await act(async()=>btn.click());expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);expect(document.activeElement).toBe(btn);
});
it('valid drag with identical envelope IDs but distinct source references retains relative occurrence',async()=>{
 const a=make(0),b=make(1),b2={...b,title:'Distinct same ID'},c=make(2),items=[a,b,b2,c],cb=callbacks();
 await mount({open:true,playQueue:items,activeEnvelope:a,...cb});const t=data(),r=upRows();expect(r[1].textContent).toContain('Distinct same ID');
 await act(async()=>{drag(r[1],'dragstart',t);drag(r[0],'drop',t)});expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);
});
