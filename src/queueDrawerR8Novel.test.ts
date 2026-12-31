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
const data=(): {effectAllowed:string;setData:(k:string,v:string)=>void;getData:(k:string)=>string}=>{const m=new Map<string,string>();return{effectAllowed:'',setData:(k:string,v:string)=>m.set(k,v),getData:(k:string)=>m.get(k)??''}};
const drag=(target:Element,type:string,transfer:ReturnType<typeof data>)=>{const e=new Event(type,{bubbles:true,cancelable:true});Object.defineProperty(e,'dataTransfer',{value:transfer});target.dispatchEvent(e)};

it('switching to suggested and back retires old transfer',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,suggestedTracks:[make(9)],...cb});
 const t=data();await act(async()=>drag(upRows()[1],'dragstart',t));
 const tabs=()=>Array.from(host.querySelectorAll<HTMLButtonElement>('.queue-drawer-tab'));
 await act(async()=>tabs()[1].click());await act(async()=>tabs()[0].click());
 await act(async()=>drag(upRows()[0],'drop',t));expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
it('failed custom MIME write grants no authority; fresh drag remains functional',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const failed=data();const put=failed.setData;failed.setData=(k,v)=>{if(k!=='text/plain')throw Error('custom MIME unavailable');put(k,v)};
 await act(async()=>{drag(upRows()[1],'dragstart',failed);drag(upRows()[0],'drop',failed)});
 expect(cb.onReorderUpNext).not.toHaveBeenCalled();
 const fresh=data();await act(async()=>{drag(upRows()[1],'dragstart',fresh);drag(upRows()[0],'drop',fresh)});
 expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);
});
it('failed transfer read consumes only existing intent and fresh drag works',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const bad=data();await act(async()=>drag(upRows()[1],'dragstart',bad));const read=bad.getData;bad.getData=()=>{throw Error('read unavailable')};
 await act(async()=>drag(upRows()[0],'drop',bad));bad.getData=read;await act(async()=>drag(upRows()[0],'drop',bad));expect(cb.onReorderUpNext).not.toHaveBeenCalled();
 const fresh=data();await act(async()=>{drag(upRows()[1],'dragstart',fresh);drag(upRows()[0],'drop',fresh)});expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);
});
it('same source/target drop retires token without reorder',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const t=data(),r=upRows();await act(async()=>{drag(r[1],'dragstart',t);drag(r[1],'drop',t);drag(r[0],'drop',t)});expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
it('drag origin cannot survive unrendered in-place source replacement with same ID',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const t=data();await act(async()=>drag(upRows()[1],'dragstart',t));items[2]={...c,title:'replacement'};
 await act(async()=>drag(upRows()[0],'drop',t));expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
it('synthetic retained transfer from unmounted instance cannot authorize new mounted origin',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const old=data();await act(async()=>drag(upRows()[1],'dragstart',old));
 await act(async()=>root.unmount());root=createRoot(host);
 await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const fresh=data();await act(async()=>drag(upRows()[1],'dragstart',fresh));
 await act(async()=>drag(upRows()[0],'drop',old));
 console.log('CROSS_MOUNT_TRANSFER_CALLS',JSON.stringify(cb.onReorderUpNext.mock.calls));
 expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
