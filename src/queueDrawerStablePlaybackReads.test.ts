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
it('closed mounted drawer does not re-scan 512 immutable queue slots on 24 unrelated playback renders',async()=>{
 const x=tracked(512), current=x.entries[0];await mount({playQueue:x.queue,activeEnvelope:current});expect(host.children.length).toBe(0);x.reset();
 for(let i=0;i<24;i++)await mount({playQueue:x.queue,activeEnvelope:current,onClose:()=>{void i}});
 console.log('CLOSED_STABLE_NUMERIC_READS',x.reads,'ticks',24,'queue',512);expect(x.reads).toBe(0);expect(host.children.length).toBe(0);
});
it('open mounted drawer avoids repeat suffix checks on stable queue and preserves rows and controls',async()=>{
 const x=tracked(12),current=x.entries[0],c=callbacks();await mount({open:true,playQueue:x.queue,activeEnvelope:current,...c});
 const rows=()=>Array.from(host.querySelectorAll('.queue-drawer-row-title')).map(e=>e.textContent);
 expect(rows()).toEqual(x.entries.map(e=>e.title));const button=host.querySelector<HTMLButtonElement>('button[data-queue-move-index="1"][data-queue-move-direction="-1"]')!;expect(button).toBeTruthy();button.focus();x.reset();
 for(let i=0;i<4;i++)await mount({open:true,playQueue:x.queue,activeEnvelope:current,...c,onClose:()=>{void i}});
 console.log('OPEN_STABLE_NUMERIC_READS',x.reads,'ticks',4,'queue',12);expect(x.reads).toBe(0);expect(rows()).toEqual(x.entries.map(e=>e.title));expect(document.activeElement).toBe(button);
 await act(async()=>button.click());expect(c.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,0);
});
it('replacement queue and index regenerate actual suffix permission, foreign active identity disables relative reorder',async()=>{
 const a=make(0),b=make(1),same=make(1),c=make(2),items=[a,b,same,c], cb=callbacks();
 await mount({open:true,playQueue:items,activeEnvelope:a,...cb});expect(host.querySelector('button[data-queue-move-index="1"]')).not.toBeNull();
 const changed=[a,c,b,same];await mount({open:true,playQueue:changed,activeEnvelope:a,...cb});
 expect(Array.from(host.querySelectorAll('.queue-drawer-row-title')).map(e=>e.textContent)).toEqual(changed.map(e=>e.title));
 await mount({open:true,playQueue:changed,queueIndex:2,activeEnvelope:b,...cb});expect(host.querySelectorAll('button[data-queue-move-index]')).toHaveLength(0);
 const foreign={...make(99),envelopeId:'audiobook:foreign-chapter'};await mount({open:true,playQueue:changed,queueIndex:0,activeEnvelope:foreign,...cb});
 expect(host.querySelectorAll('button[data-queue-move-index]')).toHaveLength(0);expect(cb.onReorderUpNext).not.toHaveBeenCalled();
 await mount({open:true,playQueue:changed,queueIndex:0,activeEnvelope:a,...cb});
 const remove=Array.from(host.querySelectorAll<HTMLButtonElement>('.queue-drawer-remove'))[1];await act(async()=>remove.click());expect(cb.onRemove).toHaveBeenCalledExactlyOnceWith(2);
});
it('accepted exact order move preserves focus and duplicate occurrences, no false action on stable rerender',async()=>{
 const a=make(0),b=make(1),c=make(2),items=[a,b,b,c],cb=callbacks();
 await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const button=host.querySelector<HTMLButtonElement>('button[data-queue-move-index="1"][data-queue-move-direction="1"]')!;
 expect(button).toBeTruthy();button.focus();await act(async()=>button.click());expect(cb.onReorderUpNext).toHaveBeenCalledExactlyOnceWith(1,2);
 const moved=[a,b,c,b];await mount({open:true,playQueue:moved,activeEnvelope:a,...cb});const expected=host.querySelector('button[data-queue-move-index="2"][data-queue-move-direction="-1"]');
 expect(document.activeElement).toBe(expected);await mount({open:true,playQueue:moved,activeEnvelope:a,...cb});expect(document.activeElement).toBe(expected);
 expect(cb.onReorderUpNext).toHaveBeenCalledTimes(1);
});
it('action revalidates actual suffix even if a caller mutates queue reference without rendering',async()=>{
 const a=make(0),b=make(1),c=make(2),d=make(3),items=[a,b,c,d],cb=callbacks();
 await mount({open:true,playQueue:items,activeEnvelope:a,...cb});
 const button=host.querySelector<HTMLButtonElement>('button[data-queue-move-index="1"][data-queue-move-direction="-1"]')!;
 expect(button).toBeTruthy();[items[1],items[2]]=[items[2],items[1]];
 await act(async()=>button.click());expect(cb.onReorderUpNext).not.toHaveBeenCalled();
});
