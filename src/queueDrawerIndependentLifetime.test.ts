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


const mime='application/x-sandbox-queue-drag';
const secondary=async(props:Partial<React.ComponentProps<typeof QueueDrawer>> & Pick<React.ComponentProps<typeof QueueDrawer>,'playQueue'>)=>{
 const node=document.createElement('div');document.body.append(node);const r=createRoot(node);
 await act(async()=>r.render(React.createElement(QueueDrawer,{open:true,onClose:noop,queueIndex:0,activeEnvelope:null,hasActivePlayback:true,recentHistory,onRemove:noop,onReorderUpNext:noop,onClear:noop,onSaveAsPlaylist:noop,...props})));
 return {node,rows:()=>Array.from(node.querySelectorAll<HTMLDivElement>('li .queue-drawer-row[draggable="true"]')),close:async()=>{await act(async()=>r.unmount());node.remove()}};
};

it('simultaneous drawer instances allocate distinct tokens and reject cross-instance retained transfer',async()=>{
 const a=make(0),b=make(1),b2={...b,title:'Distinct same ID'},c=make(2),items=[a,b,b2,c],left=callbacks(),right=callbacks();
 await mount({open:true,playQueue:items,activeEnvelope:a,...left});
 const second=await secondary({playQueue:items,activeEnvelope:a,...right});
 try{
  const x=data(),y=data();await act(async()=>{drag(upRows()[1],'dragstart',x);drag(second.rows()[1],'dragstart',y)});
  expect(x.getData(mime)).not.toBe(y.getData(mime));expect(x.getData('text/plain')).toBe('1');expect(y.getData('text/plain')).toBe('1');
  await act(async()=>drag(second.rows()[0],'drop',x));expect(right.onReorderUpNext).not.toHaveBeenCalled();
  await act(async()=>{drag(upRows()[0],'drop',x);drag(upRows()[0],'drop',x)});expect(left.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);
  const reattempt=data();await act(async()=>{drag(second.rows()[1],'dragstart',reattempt);drag(second.rows()[0],'drop',reattempt)});
  expect(right.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);
 }finally{await second.close();}
});

it('four successive unmount/remount lifetimes never reuse a module-session token; valid duplicate occurrence remains movable',async()=>{
 const a=make(0),b=make(1),b2={...b,title:'Distinct same ID'},items=[a,b,b2],cb=callbacks(),tokens=new Set<string>(),transfers:ReturnType<typeof data>[]=[];
 for(let i=0;i<4;i++){
  await mount({open:true,playQueue:items,activeEnvelope:a,...cb});const t=data();
  expect(upRows()[1].textContent).toContain('Distinct same ID');
  await act(async()=>drag(upRows()[1],'dragstart',t));tokens.add(t.getData(mime));transfers.push(t);
  if(i<3){await act(async()=>root.unmount());root=createRoot(host);}
 }
 expect(tokens.size).toBe(4);
 await act(async()=>drag(upRows()[0],'drop',transfers[0]));expect(cb.onReorderUpNext).not.toHaveBeenCalled();
 const fresh=data();await act(async()=>{drag(upRows()[1],'dragstart',fresh);drag(upRows()[0],'drop',fresh);drag(upRows()[0],'drop',fresh)});
 expect(tokens.has(fresh.getData(mime))).toBe(false);expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);
});

it('failed MIME write still cannot reuse token across next fresh drag, and partial old transfer cannot dispatch',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],cb=callbacks();
 await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const old=data(),put=old.setData;old.setData=(k,v)=>{put(k,v);if(k===mime)throw Error('fictional transfer failure')};
 await act(async()=>drag(upRows()[1],'dragstart',old));expect(old.getData(mime)).not.toBe('');
 const fresh=data();await act(async()=>drag(upRows()[1],'dragstart',fresh));expect(fresh.getData(mime)).not.toBe(old.getData(mime));
 await act(async()=>drag(upRows()[0],'drop',old));expect(cb.onReorderUpNext).not.toHaveBeenCalled();
 const retry=data();await act(async()=>{drag(upRows()[1],'dragstart',retry);drag(upRows()[0],'drop',retry)});expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);
});

it('retained cross-mount transfer cannot move new occurrence after queue replacement, advance and close; keyboard control remains valid',async()=>{
 const a=make(0),b=make(1),c=make(2),d=make(3),original=[a,b,c,d],cb=callbacks();
 await mount({open:true,playQueue:original,activeEnvelope:a,...cb});
 const old=data();await act(async()=>drag(upRows()[1],'dragstart',old));
 await act(async()=>root.unmount());root=createRoot(host);
 const replacement=[a,c,b,d];await mount({open:true,playQueue:replacement,activeEnvelope:c,queueIndex:1,...cb});
 const fresh=data();await act(async()=>drag(upRows()[1],'dragstart',fresh));expect(fresh.getData(mime)).not.toBe(old.getData(mime));
 await mount({open:false,playQueue:replacement,activeEnvelope:c,queueIndex:1,...cb});
 await mount({open:true,playQueue:replacement,activeEnvelope:c,queueIndex:1,...cb});
 await act(async()=>{drag(upRows()[0],'drop',old);drag(upRows()[0],'drop',fresh)});expect(cb.onReorderUpNext).not.toHaveBeenCalled();
 const btn=moveButton(1,-1);btn.focus();await act(async()=>btn.click());expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);expect(document.activeElement).toBe(btn);
});

it('cancelled origin in one simultaneously mounted instance does not invalidate another valid token',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,c],left=callbacks(),right=callbacks();await mount({open:true,playQueue:items,activeEnvelope:a,...left});
 const second=await secondary({playQueue:items,activeEnvelope:a,...right});
 try{const x=data(),y=data();await act(async()=>{drag(upRows()[1],'dragstart',x);drag(second.rows()[1],'dragstart',y);drag(upRows()[1],'dragend',x);drag(upRows()[0],'drop',x);drag(second.rows()[0],'drop',y);drag(second.rows()[0],'drop',y)});
 expect(left.onReorderUpNext).not.toHaveBeenCalled();expect(right.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);expect(x.getData(mime)).not.toBe(y.getData(mime));
 }finally{await second.close();}
});
