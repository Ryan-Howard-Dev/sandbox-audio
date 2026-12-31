// @vitest-environment jsdom
import {it,expect,vi,afterEach} from 'vitest';
afterEach(async () => { await new Promise(resolve => setTimeout(resolve, 25)); });
import ts from 'typescript';
import fs from 'node:fs';
import type {MediaEnvelope,AudioFsmState} from './sandboxLayer1';
import * as queueNav from './queueNavigation';
import {usesIntervalSeekTransport} from './spokenWordPlayback';
import {loadPodcastSeekIntervalSeconds,savePodcastSeekIntervalSeconds} from './podcastSettings';
import {computeSkipBackIndex} from './play/queueAdvancePolicy';
import {computeNextQueueIndexWithUpNext,loadSovereignUpNextSettings} from './sovereignUpNext';
import {tryQueueInPlaceSeek} from './play/playTapFastPath';
import {isPodcastEnvelopeId} from './podcastStorage';
// Exact existing callback bodies from the actual final103 shell and audio FSM.
// Only the device sinks are injected spies; no audio is opened.
const extractedFactories=new Map<string,Function>();
function extract(file:string,name:string,args:string[],scope:Record<string,unknown>){
 const key=JSON.stringify([file,name,args,Object.keys(scope)]);const prior=extractedFactories.get(key);if(prior)return prior(...Object.values(scope));
 const src=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const found:ts.ArrowFunction[]=[];
 function walk(n:ts.Node){if(ts.isVariableDeclaration(n)&&n.name.getText(src)===name&&n.initializer&&ts.isCallExpression(n.initializer)&&n.initializer.arguments[0]&&ts.isArrowFunction(n.initializer.arguments[0]))found.push(n.initializer.arguments[0]);ts.forEachChild(n,walk);}
 walk(src);expect(found).toHaveLength(1);
 const asyncPrefix=found[0].modifiers?.some(m=>m.kind===ts.SyntaxKind.AsyncKeyword)?'async ':'';
 const js=ts.transpileModule(`const extracted=${asyncPrefix}(${args.join(',')})=>${found[0].body.getText(src)};`,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
 const factory=new Function(...Object.keys(scope),js+';return extracted;');extractedFactories.set(key,factory);return factory(...Object.values(scope));
}
const env=(id:string,url='https://fixture.invalid/'+id,d=100,album='Album',artist='Artist'):MediaEnvelope=>({envelopeId:id,title:id,artist,album,url,durationSeconds:d,provider:'local-vault',transport:'element-src',sourceId:id});
const url='https://fixture.invalid/continuous';
const separate=[env('a'),env('b'),env('c')];
const grouped=[env('a',url,100),env('b',url,110),env('c',url,90)];
type Mode='web'|'android'|'desktop';
function harness(queue:MediaEnvelope[], index:number, live:MediaEnvelope|null, pos:number, stream:number, mode:Mode='web', state:AudioFsmState='Playing',remote=false, playbackSeconds=stream, mediaDuration=stream, rawPos=pos, rawDuration=stream) {
 const current={duration:mediaDuration,currentTime:rawPos};
 const commitPlaybackPosition=vi.fn(),nativeSeek=vi.fn(),nativeExoSeek=vi.fn(),nativeExoSeekStrict=vi.fn();
 const envelopeRef={current:live},generation={current:1},restartRequestEpochRef={current:0},userScrubbingRef={current:false},nativeAudiophileRef={current:mode==='desktop'},nativeExoRef={current:mode==='android'},nativeAudiophileOwnerEpochRef={current:1},nativeAudiophileOwnerUnknownRef={current:false},nativeAudiophileStartRef={current:null},nativeAudiophileStopRef={current:null},exoAwaitingEnvelopeIdRef={current:null as string|null},audioRef={current},userSeekedAtRef={current:0};
 const rawStatus={state:state==='Ready'?'paused':'playing',positionSecs:rawPos,durationSecs:rawDuration,error:null,available:true,wired:true,envelopeId:live?.envelopeId,currentUrl:live?.url};
 const nativePlaybackStatus=vi.fn(async()=>rawStatus),nativeExoPlaybackStatus=vi.fn(async()=>rawStatus),hasDesktopWebAuthority=vi.fn(()=>true);
 const fsmScope={state,durationSeconds:playbackSeconds,streamDurationSeconds:stream,envelopeRef,nativeAudiophileRef,nativeExoRef,audioRef,userSeekedAtRef,commitPlaybackPosition,nativeSeek,nativeExoSeek,nativeExoSeekStrict,restartRequestEpochRef,userScrubbingRef,currentPlayGeneration:()=>generation.current,nativeAudiophileOwnerEpochRef,nativeAudiophileOwnerUnknownRef,nativeAudiophileStartRef,nativeAudiophileStopRef,exoAwaitingEnvelopeIdRef,nativePlaybackStatus,nativeExoPlaybackStatus,hasDesktopWebAuthority};
 const seek=extract('src/sandboxLayer1.ts','seek',['seconds'],fsmScope);
 const restartCurrentStream=extract('src/sandboxLayer1.ts','restartCurrentStream',['expected','targetFor','isCurrentRoute'],fsmScope);
 const cancelPendingStreamRestart=extract('src/sandboxLayer1.ts','cancelPendingStreamRestart',[],fsmScope);
 const audio={envelope:live,currentTimeSeconds:pos,durationSeconds:playbackSeconds,streamDurationSeconds:stream,state,seek:vi.fn(seek),restartCurrentStream:vi.fn(restartCurrentStream),cancelPendingStreamRestart:vi.fn(cancelPendingStreamRestart)};
 const setQueueIndex=vi.fn(),handlePlayEnvelope=vi.fn(),sendConnectCommand=vi.fn(),adoptInPlaceQueueTrack=vi.fn(()=>true);
 const scope={audio,playQueue:queue,queueIndex:index,isConnectRemoteRef:{current:remote},connectRoleEpochRef:{current:0},sendConnectCommand,usesIntervalSeekTransport,loadPodcastSeekIntervalSeconds,computeSkipBackIndex,...queueNav,tryQueueInPlaceSeek,computeNextQueueIndexWithUpNext,loadSovereignUpNextSettings,repeatMode:'none',shuffleOn:false,setQueueIndex,handlePlayEnvelope,findHitCandidates:()=>[],syncThumbsFromFeedback:vi.fn(),adoptInPlaceQueueTrack,lastSkipOutcomeRef:{current:''},sovereignUpNextPodcastCountRef:{current:0},isPodcastEnvelopeId,logE2e:vi.fn()};
 const back=extract('src/sandboxLayer3.tsx','skipBack',[],scope),forward=extract('src/sandboxLayer3.tsx','skipForward',[],scope);
 return {audio,back,forward,current,commitPlaybackPosition,nativeSeek,nativeExoSeek,nativeExoSeekStrict,setQueueIndex,handlePlayEnvelope,sendConnectCommand,adoptInPlaceQueueTrack,rawStatus,nativePlaybackStatus,nativeExoPlaybackStatus,generation,restartRequestEpochRef,envelopeRef,nativeAudiophileRef,nativeExoRef,nativeAudiophileOwnerEpochRef,exoAwaitingEnvelopeIdRef,userScrubbingRef,hasDesktopWebAuthority};
}
for(const mode of ['web','android','desktop'] as Mode[]){
 it(`independent URL index1 restarts local zero (${mode})`,async()=>{const h=harness(separate,1,separate[1],20,100,mode);await h.back();expect(h.commitPlaybackPosition.mock.calls).toEqual(mode==='web'?[[0]]:[]);if(mode==='web')expect(h.current.currentTime).toBe(0);if(mode==='android')expect(h.nativeExoSeekStrict.mock.calls).toEqual([[0]]);if(mode==='desktop')expect(h.nativeSeek.mock.calls).toEqual([[0]]);expect(h.setQueueIndex).not.toHaveBeenCalled();});
 it(`continuous album index1 restarts verified offset (${mode})`,async()=>{const h=harness(grouped,1,grouped[1],145,300,mode);await h.back();expect(h.commitPlaybackPosition.mock.calls).toEqual(mode==='web'?[[100]]:[]);if(mode==='web')expect(h.current.currentTime).toBe(100);if(mode==='android')expect(h.nativeExoSeekStrict.mock.calls).toEqual([[100]]);if(mode==='desktop')expect(h.nativeSeek.mock.calls).toEqual([[100]]);});
}
it('group offset excludes preceding unrelated URL',async()=>{const q=[env('outside','https://fixture.invalid/other',77),...grouped];const h=harness(q,2,q[2],145,300);await h.back();expect(h.commitPlaybackPosition.mock.calls).toEqual([[100]]);});
it('same URL but different album or artist cannot establish offset',async()=>{const q=[grouped[0],{...grouped[1],album:'Other'},grouped[2]];const h=harness(q,1,q[1],145,300);await h.back();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();});
it('duplicate current identity does not select ambiguous occurrence',async()=>{const q=[grouped[0],grouped[1],grouped[1]];const h=harness(q,1,q[1],145,320);await h.back();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();});
it('incomplete continuous group versus measured stream duration holds',async()=>{const q=grouped.slice(0,2);const h=harness(q,1,q[1],145,300);await h.back();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();});
it('noncontiguous shared URLs cannot establish offset',async()=>{const q=[grouped[0],env('outside'),grouped[1],grouped[2]];const h=harness(q,2,q[2],145,300);await h.back();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();});
it('stale queue index versus live transport identity holds',async()=>{const h=harness(separate,1,separate[2],20,100);await h.back();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();});
it('missing live envelope holds',async()=>{const h=harness(separate,1,null,20,100);await h.back();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();});
it('resolving transport holds restart',async()=>{const h=harness(separate,1,separate[1],20,100,'web','Resolving');await h.back();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();});
it('unknown current URL holds restart',async()=>{const e={...separate[1],url:''};const h=harness(separate,1,e,20,100);await h.back();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();});
it('separate track with unresolved queue URL but matching measured local duration restarts zero',async()=>{const q=[separate[0],{...separate[1],url:''},separate[2]];const h=harness(q,1,separate[1],20,100);await h.back();expect(h.commitPlaybackPosition.mock.calls).toEqual([[0]]);});
it('empty queue with live playable envelope retains zero restart',async()=>{const h=harness([],0,separate[1],20,100);await h.back();expect(h.commitPlaybackPosition.mock.calls).toEqual([[0]]);});
it('prior track and Next queue routes unchanged at preceding threshold',async()=>{const h=harness(separate,1,separate[1],0,100);await h.back();h.forward();expect(h.setQueueIndex.mock.calls).toEqual([[0],[2]]);expect(h.handlePlayEnvelope.mock.calls.map((c:any[])=>c[0].envelopeId)).toEqual(['a','c']);expect(h.commitPlaybackPosition).not.toHaveBeenCalled();});
it('shared URL previous queue route before threshold still uses existing adoption',async()=>{const h=harness(grouped,1,grouped[1],0,300);await h.back();expect(h.setQueueIndex.mock.calls).toEqual([[0]]);expect(h.adoptInPlaceQueueTrack.mock.calls).toEqual([[grouped[0],0]]);});
it('spoken transport retains interval and clamping',async()=>{savePodcastSeekIntervalSeconds(30);for(const id of ['podcast:test','audiobook:test','audiobook-catalog:test']){const e=env(id);const h=harness([e],0,e,10,100);await h.back();h.forward();expect(h.audio.seek.mock.calls).toEqual([[0],[40]]);expect(h.setQueueIndex).not.toHaveBeenCalled();}});
it('remote transport retains host command routing',async()=>{const h=harness(separate,1,separate[1],20,100,'web','Playing',true);await h.back();h.forward();expect(h.sendConnectCommand.mock.calls).toEqual([[{cmd:'SKIP_PREV'}],[{cmd:'SKIP_NEXT'}]]);expect(h.commitPlaybackPosition).not.toHaveBeenCalled();});

it('held current identity with another continuous segment clock does not seek',async()=>{for(const pos of [20,270]){const h=harness(grouped,1,grouped[1],pos,300);await h.back();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();}});
it('last continuous item keeps valid offset on all three declared seek sinks',async()=>{for(const mode of ['web','android','desktop'] as Mode[]){const h=harness(grouped,2,grouped[2],250,300,mode);await h.back();expect(h.commitPlaybackPosition.mock.calls).toEqual(mode==='web'?[[210]]:[]);}});
it('unknown local timeline and ambiguous unmatched group hold rather than invent a restart',async()=>{const h=harness(separate,1,separate[1],20,0);await h.back();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();const g=harness(grouped,1,{...grouped[1],url:'https://fixture.invalid/changed'},145,300);await g.back();expect(g.commitPlaybackPosition).not.toHaveBeenCalled();});
