// @vitest-environment jsdom
import {describe,it,expect,vi,beforeEach} from 'vitest';
import ts from 'typescript';
import fs from 'node:fs';
import type {MediaEnvelope} from './sandboxLayer1';
import {tryQueueInPlaceSeek} from './play/playTapFastPath';
import {isPodcastEnvelopeId} from './podcastStorage';
vi.mock('./trackPrefetch',()=>({getSyncCachedPlayable:()=>null}));
beforeEach(()=>localStorage.clear());
const url='https://fixture.invalid/full-album',foreign='https://fixture.invalid/other';
const t=(id:string,d=100,u=url,album='Album'):MediaEnvelope=>({envelopeId:id,title:id,artist:'Artist',album,url:u,durationSeconds:d,provider:'local-vault',transport:'element-src',sourceId:id});
const group=[t('a'),t('b',110),t('c',90)];
const mixed=[group[0],t('x',110,url,'Other')];
const prefixed=[t('foreign',60,foreign,'Other'),...group];
const src=ts.createSourceFile('src/sandboxLayer3.tsx',fs.readFileSync('src/sandboxLayer3.tsx','utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const calls:ts.CallExpression[]=[];
function walk(n:ts.Node){if(ts.isCallExpression(n)&&n.expression.getText(src)==='tryQueueInPlaceSeek')calls.push(n);ts.forEachChild(n,walk)}
walk(src);
function slice(index:number):string {
 const call=calls[index];if(!call)throw Error('Missing actual caller');
 const stmt=call.parent.parent.parent;if(!ts.isVariableStatement(stmt))throw Error('Unexpected caller statement');
 const block=stmt.parent;if(!ts.isBlock(block))throw Error('Unexpected caller block');const position=(block as ts.Block).statements.indexOf(stmt as ts.Statement);
 if(index===0){
  const outer=block.parent;if(!ts.isIfStatement(outer))throw Error('Unexpected tap guard');const outerBlock=outer.parent;if(!ts.isBlock(outerBlock))throw Error('Unexpected tap outer block');
  const stmts=(outerBlock as ts.Block).statements;const k=stmts.indexOf(outer as ts.Statement);
  const selected=stmts.slice(k-2,k+1).map(s=>s.getText(src)).join('\n');
  if(!selected.includes('const targetQueueIdx')||!selected.includes('tryQueueInPlaceSeek'))throw Error('Unexpected tap slice');return selected;
 }
 if(index!==1||position!==1)throw Error('Unexpected ended slice');
 return (block as ts.Block).statements.map(s=>s.getText(src)).join('\n');
}
const compiled=new Map<number,string>();
for(const index of [0,1]){
 const js=ts.transpileModule('const run=async()=>{'+slice(index)+'\nreturn "fallthrough";};',{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
 compiled.set(index,js);
}
function execute(index:number,scope:Record<string,unknown>){
 return new Function(...Object.keys(scope),compiled.get(index)+';return run;')(...Object.values(scope))() as Promise<unknown>;
}
function harness(q:MediaEnvelope[],current:number,target:number,stream:number,live=q[current]){
 const track=q[target],audio={envelope:live,streamDurationSeconds:stream,durationSeconds:live?.durationSeconds??0};
 const setQueueIndex=vi.fn(),syncThumbsFromFeedback=vi.fn(),adoptInPlaceQueueTrack=vi.fn(()=>true),setMobilePlayerPending=vi.fn(),resolver=vi.fn(async()=>false),primeLockerNativeQueueFrom=vi.fn(async()=>{});
 const common={audio,tryQueueInPlaceSeek,isPodcastEnvelopeId,setQueueIndex,syncThumbsFromFeedback,adoptInPlaceQueueTrack};
 const tap=()=>execute(0,{...common,activePlayQueue:q,activeQueueIndex:current,env:track,seedEnvelope:track,isStale:()=>false,setMobilePlayerPending});
 const ended=()=>execute(1,{...common,q,track,next:target,queueIndexRef:{current},audioEnvelopeRef:{current:live},audioStreamDurationRef:{current:stream},audioDurationRef:{current:live?.durationSeconds??0},primeLockerNativeQueueFrom,playEnvelopeRef:{current:resolver},findHitCandidates:()=>[],seamless:false});
 return {tap,ended,track,setQueueIndex,adoptInPlaceQueueTrack,setMobilePlayerPending,resolver,primeLockerNativeQueueFrom};
}
describe('actual tap and ended adoption branches',()=>{
 it('all four actual source calls pass live active envelope identity',()=>{
  expect(calls).toHaveLength(4);
  expect(calls.map(c=>{const obj=c.arguments[0];expect(ts.isObjectLiteralExpression(obj)).toBe(true);const x=(obj as ts.ObjectLiteralExpression).properties.find(p=>'name' in p&&p.name?.getText(src)==='activeEnvelope');expect(x&&ts.isPropertyAssignment(x)).toBe(true);return (x as ts.PropertyAssignment).initializer.getText(src)})).toEqual(['audio.envelope','audioEnvelopeRef.current','audio.envelope','audio.envelope']);
 });
 it('tap adopts complete foreign-prefix album at local offset',async()=>{const h=harness(prefixed,1,2,300);expect(await h.tap()).toBe(true);expect(h.adoptInPlaceQueueTrack).toHaveBeenCalledWith(h.track,100);expect(h.setQueueIndex).toHaveBeenCalledWith(2)});
 it('tap ambiguous mixed release falls through ordinary resolver',async()=>{const h=harness(mixed,0,1,210);expect(await h.tap()).toBe('fallthrough');expect(h.adoptInPlaceQueueTrack).not.toHaveBeenCalled();expect(h.setQueueIndex).not.toHaveBeenCalled()});
 it('tap stale active identity refuses even with same live URL',async()=>{const h=harness(group,0,1,300,t('foreign'));expect(await h.tap()).toBe('fallthrough');expect(h.adoptInPlaceQueueTrack).not.toHaveBeenCalled()});
 it('tap preserves historical incomplete homogeneous album',async()=>{const h=harness(group.slice(0,2),0,1,3297);expect(await h.tap()).toBe(true);expect(h.adoptInPlaceQueueTrack).toHaveBeenCalledWith(h.track,100)});
 it('ended adopts complete mixed-queue group at local offset',async()=>{const h=harness(prefixed,1,2,300);await h.ended();expect(h.adoptInPlaceQueueTrack).toHaveBeenCalledWith(h.track,100);expect(h.resolver).not.toHaveBeenCalled()});
 it('ended ambiguous mixed release uses existing ordinary resolver',async()=>{const h=harness(mixed,0,1,210);await h.ended();expect(h.adoptInPlaceQueueTrack).not.toHaveBeenCalled();expect(h.resolver).toHaveBeenCalledWith(h.track,[],{seamless:false,preservePlayQueue:true})});
 it('ended stale active identity falls back despite same live URL',async()=>{const h=harness(group,0,1,300,t('foreign'));await h.ended();expect(h.adoptInPlaceQueueTrack).not.toHaveBeenCalled();expect(h.resolver).toHaveBeenCalledOnce()});
});
