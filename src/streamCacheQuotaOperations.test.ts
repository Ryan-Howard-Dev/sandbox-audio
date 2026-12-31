// @vitest-environment node
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {describe,it,expect} from 'vitest';

// Execute actual insertion/helpers with a deterministic serial IndexedDB boundary.
// No browser, network, media, package installation or physical speed claims.
const source=readFileSync(new URL('./streamCache.ts',import.meta.url),'utf8');
function section(from:string,to:string) {
 const start=source.indexOf(from),end=source.indexOf(to,start+1);
 assert.ok(start>=0&&end>start);
 return source.slice(start,end);
}
const code=stripTypeScriptTypes(
 section('async function readAllRows','async function readRow')+
 section('async function deleteRow','function envelopeFromCached')+
 section('async function putStreamCacheEntry','/** Map a playable URL')
);
const createInsert=new Function('initDB','STORE_NAME','revokeBlobUrl','indexKeys','notify','streamCacheLimitBytes','STREAM_CACHE_TTL_MS',
 code+'\nreturn putStreamCacheEntry;');
type Row={id:string;sizeBytes:number;cachedAt:number;lastPlayedAt:number;expiresAt:number;audioBlob?:{size:number}};
type Request={result?:Row[];error?:Error;onsuccess?:()=>void;onerror?:()=>void};
type TxMode='readonly'|'readwrite';
class DB {
 rows:Map<string,Row>; queue:Tx[]=[]; active:Tx|null=null;
 counts={scans:0,rowsVisited:0,deletes:0,puts:0,tx:0,writeTx:0,commits:0,aborts:0};
 failPutId:string|null=null;
 constructor(rows:Row[]){this.rows=new Map(rows.map(r=>[r.id,{...r}]));}
 transaction(_name:string,mode:TxMode){this.counts.tx++;if(mode==='readwrite')this.counts.writeTx++;const tx=new Tx(this,mode);this.queue.push(tx);queueMicrotask(()=>this.start());return tx;}
 start(){if(this.active||!this.queue.length)return;this.active=this.queue.shift()!;this.active.start();}
 done(tx:Tx){assert.equal(this.active,tx);this.active=null;queueMicrotask(()=>this.start());}
}
class Tx {
 oncomplete?:()=>void;onerror?:()=>void;onabort?:()=>void;error:Error|null=null;
 private ops:(()=>void)[]=[];private snapshot=new Map<string,Row>();private live=false;private scheduled=false;private ended=false;
 constructor(private db:DB,private mode:TxMode){}
 start(){this.snapshot=new Map(this.db.rows);this.live=true;this.pump();}
 private enqueue(run:()=>void){if(this.ended)throw Error('inactive transaction');this.ops.push(run);if(this.live)this.pump();}
 private pump(){
  if(this.scheduled||this.ended||!this.live)return;
  this.scheduled=true;
  queueMicrotask(()=>{
   this.scheduled=false;if(this.ended)return;
   const op=this.ops.shift();
   if(op){try{op();}catch(err){this.error=err as Error;this.onerror?.();this.abort();return;}this.pump();return;}
   this.ended=true;
   if(this.mode==='readwrite'){this.db.rows=this.snapshot;this.db.counts.commits++;}
   this.oncomplete?.();this.db.done(this);
  });
 }
 abort(){if(this.ended)return;this.ended=true;this.db.counts.aborts++;this.onabort?.();this.db.done(this);}
 objectStore(_name:string){
  return {
   getAll:()=>{const req:Request={};this.enqueue(()=>{this.db.counts.scans++;this.db.counts.rowsVisited+=this.snapshot.size;req.result=[...this.snapshot.values()].map(r=>({...r}));req.onsuccess?.();});return req;},
   delete:(id:string)=>{const req:Request={};this.enqueue(()=>{assert.equal(this.mode,'readwrite');this.db.counts.deletes++;this.snapshot.delete(id);req.onsuccess?.();});return req;},
   put:(row:Row)=>{const req:Request={};this.enqueue(()=>{assert.equal(this.mode,'readwrite');this.db.counts.puts++;if(this.db.failPutId===row.id)throw Error('fixture quota write failed');this.snapshot.set(row.id,{...row});req.onsuccess?.();});return req;}
  };
 }
}
const now=Date.now();
const row=(i:number,size:number):Row=>({id:'track-'+String(i).padStart(3,'0'),sizeBytes:size,cachedAt:i+1,lastPlayedAt:i+1,expiresAt:now+1e8,audioBlob:{size}});
const entry=(id:string,size:number)=>({id,title:id,artist:'Fixture',audioBlob:{size},sizeBytes:size});
function setup(rows:Row[],limit:number){
 const db=new DB(rows),index=new Set(rows.map(r=>r.id)),revoked:string[]=[];let notifications=0;
 const put=createInsert(async()=>db,'tracks',(id:string)=>revoked.push(id),index,()=>notifications++,()=>limit,1e8) as (e:ReturnType<typeof entry>)=>Promise<void>;
 return {db,index,revoked,put,notifications:()=>notifications,bytes:()=>[...db.rows.values()].reduce((n,r)=>n+r.sizeBytes,0)};
}
describe('stream-cache quota storage work and retention',()=>{
 it('64-row full cache insertion evicts only the oldest and uses one snapshot',async()=>{
  const rows=Array.from({length:64},(_,i)=>row(i,2));const h=setup(rows,128);
  await h.put(entry('new',1));
  console.log('quota pressure',h.db.counts,'retained',h.db.rows.size,'bytes',h.bytes());
  expect(h.db.counts.scans).toBe(1);expect(h.db.counts.rowsVisited).toBe(64);
  expect(h.db.counts.deletes).toBe(1);expect(h.db.counts.writeTx).toBe(1);
  expect(h.db.rows.has(rows[0].id)).toBe(false);expect(h.db.rows.has(rows[1].id)).toBe(true);expect(h.db.rows.has(rows[63].id)).toBe(true);
  expect(h.db.rows.has('new')).toBe(true);expect(h.db.rows.size).toBe(64);expect(h.bytes()).toBe(127);
  expect(h.index.size).toBe(64);expect(h.revoked).toEqual([rows[0].id,'new']);expect(h.notifications()).toBe(1);
 });
 it('below quota insertion retains all and scans once',async()=>{
  const rows=Array.from({length:64},(_,i)=>row(i,1));const h=setup(rows,128);
  await h.put(entry('new',2));
  console.log('under quota',h.db.counts,'retained',h.db.rows.size);
  expect(h.db.counts.scans).toBe(1);expect(h.db.counts.rowsVisited).toBe(64);expect(h.db.counts.deletes).toBe(0);
  expect(h.db.rows.size).toBe(65);expect(h.bytes()).toBe(66);expect(h.index.size).toBe(65);
 });
 it('replacement counts only new bytes and never evicts its own key',async()=>{
  const rows=Array.from({length:64},(_,i)=>row(i,2));const h=setup(rows,128);
  await h.put(entry(rows[63].id,3));
  expect(h.db.counts.scans).toBe(1);expect(h.db.counts.deletes).toBe(1);
  expect(h.db.rows.size).toBe(63);expect(h.db.rows.get(rows[63].id)?.sizeBytes).toBe(3);
  expect(h.db.rows.has(rows[0].id)).toBe(false);expect(h.db.rows.has(rows[1].id)).toBe(true);expect(h.bytes()).toBe(127);
 });
 it('same-size overwrite does not evict anything at exact quota',async()=>{
  const rows=[row(0,5),row(1,5)];const h=setup(rows,10);
  await h.put(entry(rows[0].id,5));
  expect(h.db.counts.scans).toBe(1);expect(h.db.counts.deletes).toBe(0);expect(h.db.rows.size).toBe(2);expect(h.bytes()).toBe(10);
 });
 it('expiry removes stale entries before quota accounting and keeps valid entries',async()=>{
  const expired={...row(0,70),expiresAt:now-100};const valid=row(1,20);const h=setup([expired,valid],100);
  await h.put(entry('new',70));
  expect(h.db.counts.scans).toBe(1);expect(h.db.counts.deletes).toBe(1);expect(h.db.rows.has(expired.id)).toBe(false);
  expect(h.db.rows.has(valid.id)).toBe(true);expect(h.bytes()).toBe(90);
 });
 it('single oversize entry rejects without deleting healthy cache',async()=>{
  const rows=[row(0,20),row(1,20)];const h=setup(rows,100);
  await expect(h.put(entry('too-large',101))).rejects.toThrow();
  expect(h.db.counts.scans).toBe(0);expect(h.db.counts.deletes).toBe(0);expect(h.db.counts.puts).toBe(0);expect(h.db.rows.size).toBe(2);
 });
 it('concurrent writes serialize quota admission and retain both new entries',async()=>{
  const rows=Array.from({length:64},(_,i)=>row(i,2));const h=setup(rows,128);
  await Promise.all([h.put(entry('new-A',2)),h.put(entry('new-B',2))]);
  console.log('concurrent quota',h.db.counts,'retained',h.db.rows.size);
  expect(h.db.counts.scans).toBe(2);expect(h.db.counts.deletes).toBe(2);expect(h.db.counts.writeTx).toBe(2);
  expect(h.db.rows.size).toBe(64);expect(h.bytes()).toBe(128);expect(h.db.rows.has('new-A')).toBe(true);expect(h.db.rows.has('new-B')).toBe(true);expect(h.index.size).toBe(64);
 });
 it('failed insertion rolls back expiry and LRU deletes, and never revokes live URLs/index',async()=>{
  const expired={...row(0,20),expiresAt:now-100};const rows=[expired,row(1,40),row(2,40)];const h=setup(rows,100);h.db.failPutId='failed';
  await expect(h.put(entry('failed',50))).rejects.toThrow();
  expect(h.db.rows.size).toBe(3);expect(h.bytes()).toBe(100);expect(h.db.rows.has(expired.id)).toBe(true);
  expect(h.index.size).toBe(3);expect(h.revoked).toEqual([]);expect(h.notifications()).toBe(0);expect(h.db.counts.aborts).toBe(1);
 });
});
