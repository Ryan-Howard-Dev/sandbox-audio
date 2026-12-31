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
 const isConnectRemoteRef={current:remote},connectRoleEpochRef={current:0};
 const scope={audio,playQueue:queue,queueIndex:index,isConnectRemoteRef,connectRoleEpochRef,sendConnectCommand,usesIntervalSeekTransport,loadPodcastSeekIntervalSeconds,computeSkipBackIndex,...queueNav,tryQueueInPlaceSeek,computeNextQueueIndexWithUpNext,loadSovereignUpNextSettings,repeatMode:'none',shuffleOn:false,setQueueIndex,handlePlayEnvelope,findHitCandidates:()=>[],syncThumbsFromFeedback:vi.fn(),adoptInPlaceQueueTrack,lastSkipOutcomeRef:{current:''},sovereignUpNextPodcastCountRef:{current:0},isPodcastEnvelopeId,logE2e:vi.fn()};
 const back=extract('src/sandboxLayer3.tsx','skipBack',[],scope),forward=extract('src/sandboxLayer3.tsx','skipForward',[],scope);
 return {audio,back,forward,current,isConnectRemoteRef,connectRoleEpochRef, audioRef,userSeekedAtRef,nativeAudiophileOwnerUnknownRef,nativeAudiophileStartRef,nativeAudiophileStopRef,commitPlaybackPosition,nativeSeek,nativeExoSeek,nativeExoSeekStrict,setQueueIndex,handlePlayEnvelope,sendConnectCommand,adoptInPlaceQueueTrack,rawStatus,nativePlaybackStatus,nativeExoPlaybackStatus,generation,restartRequestEpochRef,envelopeRef,nativeAudiophileRef,nativeExoRef,nativeAudiophileOwnerEpochRef,exoAwaitingEnvelopeIdRef,userScrubbingRef,hasDesktopWebAuthority};
}

// Existing source publishes display duration/position independently of raw stream duration/position.

// Novel exact callback tests: current promise timing, split clocks and transport failure.
const groupedLast=()=>harness(grouped,2,grouped[2],90,300,'android','Playing',false,90,300,250,300);
function waitStatus(h:ReturnType<typeof harness>,branch='android'){let release!:(v:typeof h.rawStatus)=>void;const source=branch==='desktop'?h.nativePlaybackStatus:h.nativeExoPlaybackStatus;source.mockImplementationOnce(()=>new Promise(r=>{release=r}));return ()=>release(h.rawStatus);}
it('two concurrent Android restart requests only newest response seeks exact raw offset',async()=>{const h=groupedLast();const releaseFirst=waitStatus(h);const first=h.back();const releaseSecond=waitStatus(h);const second=h.back();releaseSecond();expect(await second).toBe(true);releaseFirst();expect(await first).toBe(false);expect(h.nativeExoSeekStrict.mock.calls).toEqual([[210]]);expect(h.commitPlaybackPosition).not.toHaveBeenCalled();});
it('desktop exact native split raw offset with paused status is valid; unknown ownership after await is not',async()=>{const h=harness(grouped,2,grouped[2],90,300,'desktop','Ready',false,90,300,250,300);expect(await h.back()).toBe(true);expect(h.nativeSeek.mock.calls).toEqual([[210]]);const release=waitStatus(h,'desktop');const p=h.back();h.nativeAudiophileOwnerUnknownRef.current=true;release();expect(await p).toBe(false);expect(h.nativeSeek.mock.calls).toEqual([[210]]);});
it('Android raw status availability/wiring/error/empty identity hold before any sink',async()=>{for(const invalid of [{available:false},{wired:false},{error:'fixture error'},{envelopeId:undefined},{currentUrl:undefined},{state:'loading'}]){const h=groupedLast();Object.assign(h.rawStatus,invalid);expect(await h.back()).toBe(false);expect(h.nativeExoSeekStrict).not.toHaveBeenCalled();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();}});
it('actual beginScrub invalidates late raw status even if user completes scrub before response',async()=>{const h=groupedLast();const release=waitStatus(h);const p=h.back();const begin=extract('src/sandboxLayer1.ts','beginScrub',[],{restartRequestEpochRef:h.restartRequestEpochRef,userScrubbingRef:h.userScrubbingRef});begin();h.userScrubbingRef.current=false;release();expect(await p).toBe(false);expect(h.nativeExoSeekStrict).not.toHaveBeenCalled();});
it('Connect switches to remote while local raw status pending must hold local restart',async()=>{const h=groupedLast();const release=waitStatus(h);const p=h.back();h.isConnectRemoteRef.current=true;h.connectRoleEpochRef.current++;release();const result=await p;console.log('CONNECT AFTER ROLE CHANGE',result,JSON.stringify(h.nativeExoSeekStrict.mock.calls),JSON.stringify(h.commitPlaybackPosition.mock.calls));expect.soft(result).toBe(false);expect.soft(h.nativeExoSeek).not.toHaveBeenCalled();expect.soft(h.commitPlaybackPosition).not.toHaveBeenCalled();});
it('desktop failed raw seek must not report restart position or success',async()=>{const h=harness(grouped,2,grouped[2],90,300,'desktop','Playing',false,90,300,250,300);h.nativeSeek.mockRejectedValueOnce(Error('fixture native seek rejected'));expect(await h.back()).toBe(false);expect(h.commitPlaybackPosition).not.toHaveBeenCalled();});
it('web currentTime setter failure must not report restart position or success',async()=>{const h=harness(grouped,2,grouped[2],90,300,'web','Playing',false,90,300,250,300);Object.defineProperty(h.current,'currentTime',{get:()=>250,set:()=>{throw Error('fixture setter rejected')}});expect(await h.back()).toBe(false);expect(h.commitPlaybackPosition).not.toHaveBeenCalled();});
it('actual Android strict wrapper propagates rejected plugin; restart must not claim success or commit',async()=>{const h=groupedLast();const src=ts.createSourceFile('androidNativePlayback.ts',fs.readFileSync('src/androidNativePlayback.ts','utf8'),ts.ScriptTarget.Latest,true);const f=src.statements.filter(ts.isFunctionDeclaration).find(n=>n.name?.text==='nativeExoSeekStrict')!;expect(f).toBeTruthy();const pluginSeek=vi.fn(async()=>{throw Error('fixture inactive native seek')});const actual=new Function('isAndroidNativePlaybackPlatform','NativeExoPlayback',`return async (seconds)=>${f.body!.getText(src)}`)(()=>true,{seek:pluginSeek});h.nativeExoSeekStrict.mockImplementationOnce(actual);const result=await h.back();console.log('ACTUAL EXO WRAPPER REJECTION',result,JSON.stringify(pluginSeek.mock.calls),JSON.stringify(h.commitPlaybackPosition.mock.calls));expect.soft(result).toBe(false);expect(pluginSeek).toHaveBeenCalledOnce();expect.soft(h.commitPlaybackPosition).not.toHaveBeenCalled();});

it('remote then local while native status pending invalidates original role epoch',async()=>{const h=groupedLast();const release=waitStatus(h);const p=h.back();h.isConnectRemoteRef.current=true;h.connectRoleEpochRef.current++;h.isConnectRemoteRef.current=false;h.connectRoleEpochRef.current++;release();expect(await p).toBe(false);expect(h.nativeExoSeekStrict).not.toHaveBeenCalled();});
it('late Android acknowledgement after role changes does not commit UI or report current admission',async()=>{const h=groupedLast();let finish!:()=>void;let entered!:()=>void;const called=new Promise<void>(r=>{entered=r});h.nativeExoSeekStrict.mockImplementationOnce(()=>{entered();return new Promise<void>(r=>{finish=r})});const p=h.back();await called;expect(h.nativeExoSeekStrict.mock.calls).toEqual([[210]]);expect(h.commitPlaybackPosition).not.toHaveBeenCalled();h.isConnectRemoteRef.current=true;h.connectRoleEpochRef.current++;finish();expect(await p).toBe(false);expect(h.commitPlaybackPosition).not.toHaveBeenCalled();expect(h.userSeekedAtRef.current).toBe(0);});
it('late desktop acknowledgment after newer generation is not accepted and never commits UI',async()=>{const h=harness(grouped,2,grouped[2],90,300,'desktop','Playing',false,90,300,250,300);let finish!:()=>void;let entered!:()=>void;const called=new Promise<void>(r=>{entered=r});h.nativeSeek.mockImplementationOnce(()=>{entered();return new Promise<void>(r=>{finish=r})});const p=h.back();await called;expect(h.commitPlaybackPosition).not.toHaveBeenCalled();h.generation.current++;finish();expect(await p).toBe(false);expect(h.commitPlaybackPosition).not.toHaveBeenCalled();expect(h.userSeekedAtRef.current).toBe(0);});
it('current Android bridge admission does not fabricate a native position; existing polling may report it later',async()=>{const h=groupedLast();expect(await h.back()).toBe(true);expect(h.nativeExoSeekStrict.mock.calls).toEqual([[210]]);expect(h.nativeExoSeek).not.toHaveBeenCalled();expect(h.commitPlaybackPosition).not.toHaveBeenCalled();expect(h.userSeekedAtRef.current).toBeGreaterThan(0);});
