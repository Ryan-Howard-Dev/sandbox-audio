// @vitest-environment jsdom
import {it,expect,vi} from 'vitest';
import ts from 'typescript';
import fs from 'node:fs';
import type {MediaEnvelope,AudioFsmState} from './sandboxLayer1';
import * as queueNav from './queueNavigation';
import {usesIntervalSeekTransport} from './spokenWordPlayback';
import {loadPodcastSeekIntervalSeconds,savePodcastSeekIntervalSeconds,PODCAST_SEEK_INTERVALS} from './podcastSettings';
import {computeSkipBackIndex} from './play/queueAdvancePolicy';
import {computeNextQueueIndexWithUpNext,loadSovereignUpNextSettings} from './sovereignUpNext';
import {tryQueueInPlaceSeek} from './play/playTapFastPath';
import {isPodcastEnvelopeId} from './podcastStorage';
import {catalogPlaybackDisplayPosition,resolveCatalogAwareDuration} from './catalogPlaybackDuration';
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

// Existing source publishes display duration/position independently of raw stream duration/position.
function androidDisplay(raw:number,stream:number,catalog:number){const playback=resolveCatalogAwareDuration(stream,catalog);return {playback,display:catalogPlaybackDisplayPosition(raw,stream,catalog,playback)};}
it('Android real clamped last-segment display clock must not suppress valid restart',async()=>{
 const c=androidDisplay(250,300,grouped[2].durationSeconds);expect(c).toEqual({playback:90,display:90});
 const h=harness(grouped,2,grouped[2],c.display,300,'android','Playing',false,c.playback,300,250,300);await h.back();
 expect(h.nativeExoSeekStrict.mock.calls).toEqual([[210]]);
});
it('Android actual middle-segment clamped clock still falls within offset guard',async()=>{
 const c=androidDisplay(145,300,grouped[1].durationSeconds);expect(c).toEqual({playback:110,display:110});
 const h=harness(grouped,1,grouped[1],c.display,300,'android','Playing',false,c.playback,300,145,300);await h.back();expect(h.nativeExoSeekStrict.mock.calls).toEqual([[100]]);
});
it('Android stale raw clock cannot be proven current solely from a clamped display position',async()=>{
 const c=androidDisplay(270,300,grouped[1].durationSeconds);expect(c).toEqual({playback:110,display:110});
 const h=harness(grouped,1,grouped[1],c.display,300,'android','Playing',false,c.playback,300,270,300);await h.back();expect(h.nativeExoSeekStrict).not.toHaveBeenCalled();
});
it('Desktop exact native seek body must not clamp a verified shared stream offset to catalog duration in split state',async()=>{
 const h=harness(grouped,2,grouped[2],250,300,'desktop','Playing',false,90);await h.back();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();expect(h.nativeSeek.mock.calls).toEqual([[210]]);
});
it('Desktop native raw timeline after current actual duration poll maintains valid offset when stream field absent',async()=>{
 const h=harness(grouped,2,grouped[2],250,0,'desktop','Playing',false,300,300,250,300);await h.back();expect(h.nativeSeek.mock.calls).toEqual([[210]]);
});
it('Desktop in-place adoption snapshot with measured stream unknown holds rather than seek from catalog-only duration',async()=>{
 const h=harness(grouped,2,grouped[2],250,0,'desktop','Playing',false,90,90,250,0);await h.back();expect(h.nativeSeek).not.toHaveBeenCalled();
});
it('Web actual raw media clock and separate display duration keeps compound offset',async()=>{
 const h=harness(grouped,2,grouped[2],250,300,'web','Playing',false,resolveCatalogAwareDuration(300,90),300);await h.back();expect(h.current.currentTime).toBe(210);
});
it('Web separate URLs use track-local zero on split display duration fixture',async()=>{
 const q=[env('previous',undefined,123),env('current',undefined,80)];const h=harness(q,1,q[1],20,81,'web','Playing',false,80,81);await h.back();expect(h.current.currentTime).toBe(0);
});
it('Current identity mismatch holds on all three actual sink branches',async()=>{for(const mode of ['web','android','desktop'] as Mode[]){const h=harness(grouped,1,grouped[2],250,300,mode,'Playing',false,90);await h.back();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();}});
it('Speech preferences from actual allowed settings preserve relative clamp, not global queue offset',async()=>{for(const value of PODCAST_SEEK_INTERVALS){savePodcastSeekIntervalSeconds(value);for(const id of ['podcast:x','audiobook:x','audiobook-catalog:x']){const e=env(id,undefined,100);const h=harness([env('prior'),e],1,e,80,100,'android','Playing',false,100);await h.back();h.forward();expect(h.nativeExoSeek.mock.calls).toEqual([[Math.max(0,80-value)],[Math.min(100,80+value)]]);expect(h.setQueueIndex).not.toHaveBeenCalled();}}});
it('Next and previous below threshold remain music track navigation',async()=>{const h=harness(separate,1,separate[1],1,100);await h.back();h.forward();expect(h.setQueueIndex.mock.calls).toEqual([[0],[2]]);expect(h.handlePlayEnvelope.mock.calls.map((x:any[])=>x[0].envelopeId)).toEqual(['a','c']);});

it('fresh Android raw status identity mismatch holds before any seek',async()=>{const h=harness(grouped,2,grouped[2],90,300,'android','Playing',false,90,300,250,300);h.rawStatus.envelopeId='other';await h.back();expect(h.nativeExoSeekStrict).not.toHaveBeenCalled();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();});
it('fresh Android same identity but wrong raw URL holds',async()=>{const h=harness(grouped,2,grouped[2],90,300,'android','Playing',false,90,300,250,300);h.rawStatus.currentUrl='https://fixture.invalid/other';await h.back();expect(h.nativeExoSeekStrict).not.toHaveBeenCalled();});
it('unknown raw position or duration holds instead of display fallback',async()=>{for(const [rawPos,rawDuration] of [[NaN,300],[250,0],[301,300]]){const h=harness(grouped,2,grouped[2],90,300,'android','Playing',false,90,300,rawPos,rawDuration);await h.back();expect(h.nativeExoSeekStrict).not.toHaveBeenCalled();}});
it('late native status after play generation changes is ignored',async()=>{const h=harness(grouped,2,grouped[2],90,300,'android','Playing',false,90,300,250,300);let release!:(v:typeof h.rawStatus)=>void;h.nativeExoPlaybackStatus.mockImplementationOnce(()=>new Promise(r=>{release=r}));const pending=h.back();h.generation.current++;release(h.rawStatus);await pending;expect(h.nativeExoSeekStrict).not.toHaveBeenCalled();});
it('late native status after envelope replacement with same ID but other source is ignored',async()=>{const h=harness(grouped,2,grouped[2],90,300,'android','Playing',false,90,300,250,300);let release!:(v:typeof h.rawStatus)=>void;h.nativeExoPlaybackStatus.mockImplementationOnce(()=>new Promise(r=>{release=r}));const pending=h.back();h.envelopeRef.current={...grouped[2],url:'https://fixture.invalid/changed'};release(h.rawStatus);await pending;expect(h.nativeExoSeekStrict).not.toHaveBeenCalled();});
it('native owner transition during status read cancels desktop restart',async()=>{const h=harness(grouped,2,grouped[2],250,300,'desktop','Playing',false,90);let release!:(v:typeof h.rawStatus)=>void;h.nativePlaybackStatus.mockImplementationOnce(()=>new Promise(r=>{release=r}));const pending=h.back();h.nativeAudiophileOwnerEpochRef.current++;release(h.rawStatus);await pending;expect(h.nativeSeek).not.toHaveBeenCalled();});
it('a later ordinary seek cancels outstanding raw restart without changing generic sink semantics',async()=>{const h=harness(grouped,2,grouped[2],90,300,'android','Playing',false,90,300,250,300);let release!:(v:typeof h.rawStatus)=>void;h.nativeExoPlaybackStatus.mockImplementationOnce(()=>new Promise(r=>{release=r}));const pending=h.back();h.audio.seek(5);release(h.rawStatus);await pending;expect(h.nativeExoSeek.mock.calls).toEqual([[5]]);});
it('unconfirmed native adoption or scrub holds without status/seek',async()=>{const h=harness(grouped,2,grouped[2],90,300,'android','Playing',false,90,300,250,300);h.exoAwaitingEnvelopeIdRef.current=grouped[2].envelopeId;await h.back();expect(h.nativeExoPlaybackStatus).not.toHaveBeenCalled();h.exoAwaitingEnvelopeIdRef.current=null;h.userScrubbingRef.current=true;await h.back();expect(h.nativeExoSeekStrict).not.toHaveBeenCalled();});
it('raw reader failure and unknown web owner fail closed',async()=>{const h=harness(grouped,2,grouped[2],90,300,'android','Playing',false,90,300,250,300);h.nativeExoPlaybackStatus.mockRejectedValueOnce(Error('fixture status vanished'));await h.back();expect(h.nativeExoSeekStrict).not.toHaveBeenCalled();const w=harness(grouped,2,grouped[2],250,300);w.hasDesktopWebAuthority.mockReturnValue(false);await w.back();expect(w.commitPlaybackPosition).not.toHaveBeenCalled();});

it('Next immediately cancels pending raw restart before asynchronous in-place adoption',async()=>{const h=harness(grouped,1,grouped[1],110,300,'android','Playing',false,110,300,145,300);let release!:(v:typeof h.rawStatus)=>void;h.nativeExoPlaybackStatus.mockImplementationOnce(()=>new Promise(r=>{release=r}));const pending=h.back();h.forward();expect(h.setQueueIndex.mock.calls).toEqual([[2]]);release(h.rawStatus);await pending;expect(h.nativeExoSeekStrict).not.toHaveBeenCalled();});
