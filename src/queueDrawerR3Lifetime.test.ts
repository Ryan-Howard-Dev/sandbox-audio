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

it('valid fresh remount drag has a distinct origin token and dispatches once',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const old=data();await act(async()=>drag(upRows()[1],'dragstart',old));
 await act(async()=>root.unmount());root=createRoot(host);await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const fresh=data();await act(async()=>drag(upRows()[1],'dragstart',fresh));
 const mime='application/x-sandbox-queue-drag';expect(old.getData(mime)).not.toBe(fresh.getData(mime));
 await act(async()=>{drag(upRows()[0],'drop',fresh);drag(upRows()[0],'drop',fresh)});
 expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);
});
it('fresh drag after rejected synthetic retained transfer is still valid',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const old=data();await act(async()=>drag(upRows()[1],'dragstart',old));
 await act(async()=>root.unmount());root=createRoot(host);await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const fresh=data();await act(async()=>drag(upRows()[1],'dragstart',fresh));
 await act(async()=>drag(upRows()[0],'drop',old));expect(cb.onReorderUpNext).not.toHaveBeenCalled();
 const retry=data();await act(async()=>{drag(upRows()[1],'dragstart',retry);drag(upRows()[0],'drop',retry)});
 expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);
});
