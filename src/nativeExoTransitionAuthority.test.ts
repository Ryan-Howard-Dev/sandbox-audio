// @vitest-environment jsdom
import {beforeEach,expect,it,vi} from 'vitest';import fs from 'node:fs';import ts from 'typescript';import type {MediaEnvelope} from './sandboxLayer1';import type {NativeExoPlaybackEvent,NativeExoPlaybackStatus} from './androidNativePlayback';
import {findQueueIndexForExoTransition,isExoMediaItemTransitionEvent,envelopeIdFromExoMediaId} from './play/exoQueueSync';import {shouldAdoptNativeExoTransition,EXO_TRANSITION_REASON_AUTO} from './play/queueAdvanceGate';import {saveLastPlayIntent,loadLastPlayIntent} from './lastPlayIntent';import {mapNativeExoStateToFsm} from './androidNativePlayback';import {resolveCatalogAwareDuration,catalogPlaybackDisplayPosition} from './catalogPlaybackDuration';
beforeEach(()=>{localStorage.clear();sessionStorage.clear()});
const aUrl='https://fixture.invalid/cache-a', bUrl='https://fixture.invalid/cache-b', liveB='content://fixture/stream-cache/b';
const track=(id:string,url:string):MediaEnvelope=>({envelopeId:id,title:'F '+id,artist:'F',album:'F',url,durationSeconds:120,provider:'stream-cache',transport:'element-src',sourceId:id});
function nodes(file:string,name:string){
 const s=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,file.endsWith('tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);let arrow:ts.ArrowFunction|undefined;
 function walk(n:ts.Node){if(ts.isVariableDeclaration(n)&&n.name.getText(s)===name&&n.initializer&&ts.isCallExpression(n.initializer)&&ts.isArrowFunction(n.initializer.arguments[0]))arrow=n.initializer.arguments[0];
 if(name==='transitionEffect'&&ts.isCallExpression(n)&&n.expression.getText(s)==='useEffect'&&ts.isArrowFunction(n.arguments[0])&&n.arguments[0].getText(s).includes('const onExoTransition ='))arrow=n.arguments[0];ts.forEachChild(n,walk)}walk(s);return arrow?.getText(s);
}
function bind(text:string,scope:Record<string,unknown>){const js=ts.transpileModule('const actual='+text,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;return new Function(...Object.keys(scope),js+';return actual')(...Object.values(scope))}
const ref=<T,>(current:T)=>({current});const generation=ref(3);
function mount(folder:string){
 const a=track('a',aUrl),b=track('b',bUrl),q=[a,b];
 const s1=folder+'/src/sandboxLayer1.ts',s3=folder+'/src/sandboxLayer3.tsx';
 const status:NativeExoPlaybackStatus={available:true,wired:true,message:'fixture',state:'playing',positionSecs:1.5,durationSecs:120,queueIndex:1,queueLength:2,currentUrl:liveB,envelopeId:'b',queueEpoch:'epoch'};
 const sink={currentSrc:aUrl,src:aUrl,currentTime:3,duration:120,readyState:4,error:null};
 const engine={envelopeRef:ref<MediaEnvelope|null>(a),audioRef:ref(sink),state:'Playing',currentPlayGeneration:()=>generation.current,nativeExoRef:ref(true),nativeAudiophileRef:ref(false),nativeAudiophileOwnerUnknownRef:ref(false),nativeAudiophileStartRef:ref(null),nativeAudiophileStopRef:ref(null),nativeAudiophileOwnerEpochRef:ref(0),nativeQueueEpochRef:ref('epoch'),restartRequestEpochRef:ref(0),userScrubbingRef:ref(false),exoAwaitingEnvelopeIdRef:ref(null),pendingAutoPlayRef:ref(false),playbackRequestedRef:ref(true),catalogTrackEndFiredRef:ref(false),nativeExoEndedRef:ref(false),nativeExoTruncatedHealRef:ref(false),userSeekedAtRef:ref(0),lastRenderedExoPosRef:ref(100),nativeExoLastPosRef:ref(100),latestDisplayPosRef:ref(100),exoPlaybackAnchorRef:ref(null),userPausedRef:ref(false),systemPauseRef:ref(false),setEnvelope:vi.fn(),saveLastPlayIntent:vi.fn(saveLastPlayIntent),setDurationSeconds:vi.fn(),setStreamDurationSeconds:vi.fn(),setCurrentTimeSeconds:vi.fn(),setState:vi.fn(),nativeExoUpdateTrackMetadata:vi.fn(),nativeExoSeek:vi.fn(),nativeSeek:vi.fn(),setNativeExoEffectivePlaying:vi.fn(),hasDesktopWebAuthority:()=>true,playbackUrlsMatch:(a:string,b:string)=>a===b,nativeExoPlaybackStatus:vi.fn(async()=>status),mapNativeExoStateToFsm,resolveCatalogAwareDuration,catalogPlaybackDisplayPosition,EXO_TRANSITION_REASON_AUTO,envelopeIdFromExoMediaId};
 const old=bind(nodes(s1,'adoptQueueTrack')!,engine);const webText=nodes(s1,'adoptVerifiedWebQueueTrack');const nativeText=nodes(s1,'adoptVerifiedNativeExoTransition');
 const audio={envelope:a,streamDurationSeconds:120,nativeExoActive:true,adoptQueueTrack:old,adoptVerifiedWebQueueTrack:webText?bind(webText,engine):undefined,adoptVerifiedNativeExoTransition:nativeText?bind(nativeText,engine):undefined,prebufferUrl:vi.fn()};
 const queueIndexRef=ref(0),audioEnvelopeRef=ref<MediaEnvelope|null>(a),playQueueRef=ref(q),isConnectRemoteRef=ref(false),connectRoleEpochRef=ref(0),exoGaplessTransitionAtRef=ref(0),nav=ref({atMs:0} as {atMs:number,envelopeId?:string});
 const seed=vi.fn(), setQueueIndex=vi.fn((index:number)=>{queueIndexRef.current=index}),thumb=vi.fn(),prime=vi.fn(async()=>{}),prefetch=vi.fn(),findHitCandidates=vi.fn();
 const shell={audio,audioEnvelopeRef,audioStreamDurationRef:ref(120),isConnectRemoteRef,connectRoleEpochRef,resolveLockerEntryAlbumArt:()=>undefined,resolvePlaybackCoverArt:()=>undefined,applyPlaybackDisplaySeed:seed,enrichEnvelopeWithPlaybackLockerArt:async(t:MediaEnvelope)=>t};
 const adoptInPlaceQueueTrack=bind(nodes(s3,'adoptInPlaceQueueTrack')!,shell);
 let listener:((event:Event)=>void)|undefined;
 const window={addEventListener:(_name:string,fn:(event:Event)=>void)=>{listener=fn},removeEventListener:vi.fn()};
 const scope={...shell,window,adoptInPlaceQueueTrack,playQueueRef,queueIndexRef,repeatModeRef:ref('none'),exoGaplessTransitionAtRef,lastJsInitiatedNativeNav:()=>nav.current,isExoMediaItemTransitionEvent,findQueueIndexForExoTransition,shouldAdoptNativeExoTransition,EXO_TRANSITION_REASON_AUTO,envelopeIdFromExoMediaId,logE2e:vi.fn(),setQueueIndex,syncThumbsFromFeedback:thumb,primeLockerNativeQueueFrom:prime,prefetchUpcomingQueueTracks:prefetch,findHitCandidates,currentPlayGeneration:()=>generation.current};
 const cleanup=bind(nodes(s3,'transitionEffect')!,scope)();
 const event:NativeExoPlaybackEvent={event:'mediaItemTransition',index:1,queueLength:2,reason:1,mediaId:'env:b',url:liveB};
 const dispatch=(detail:NativeExoPlaybackEvent=event)=>listener!({detail} as unknown as Event);
 const flush=async()=>{for(let i=0;i<20;i++)await Promise.resolve()};
 return {q,a,b,status,engine,audio,seed,setQueueIndex,thumb,prime,prefetch,nav,queueIndexRef,audioEnvelopeRef,playQueueRef,isConnectRemoteRef,connectRoleEpochRef,exoGaplessTransitionAtRef,event,dispatch,flush,cleanup,adoptInPlaceQueueTrack};
}
function noCommit(h:ReturnType<typeof mount>){
 expect(h.queueIndexRef.current).toBe(0);expect(h.engine.envelopeRef.current).toBe(h.a);expect(h.engine.setEnvelope).not.toHaveBeenCalled();expect(h.engine.saveLastPlayIntent).not.toHaveBeenCalled();expect(h.seed).not.toHaveBeenCalled();expect(h.thumb).not.toHaveBeenCalled();expect(h.prime).not.toHaveBeenCalled();expect(h.prefetch).not.toHaveBeenCalled();expect(h.exoGaplessTransitionAtRef.current).toBe(0);expect(h.engine.nativeExoSeek).not.toHaveBeenCalled();expect(h.engine.nativeSeek).not.toHaveBeenCalled();expect(h.engine.nativeExoUpdateTrackMetadata).not.toHaveBeenCalled();
}
it('verified native automatic transition commits current item, persistence and index without resetting playback or seeking',async()=>{
 const h=mount('.');h.dispatch();await h.flush();expect(h.engine.nativeExoPlaybackStatus).toHaveBeenCalledOnce();expect(h.engine.envelopeRef.current).toMatchObject({envelopeId:'b',url:bUrl});expect(loadLastPlayIntent()).toMatchObject({envelopeId:'b',url:bUrl});expect(h.queueIndexRef.current).toBe(1);expect(h.seed).toHaveBeenCalledOnce();expect(h.thumb).toHaveBeenCalledWith('b');expect(h.prime).toHaveBeenCalledOnce();expect(h.prefetch).toHaveBeenCalledOnce();expect(h.engine.setCurrentTimeSeconds).toHaveBeenCalledWith(1.5);expect(h.engine.setState).toHaveBeenCalledWith('Playing');expect(h.engine.nativeExoSeek).not.toHaveBeenCalled();expect(h.engine.nativeExoUpdateTrackMetadata).not.toHaveBeenCalled();expect(h.engine.nativeSeek).not.toHaveBeenCalled()
});
it('loading transition records actual loading state without claiming audible output',async()=>{
 const h=mount('.');h.status.state='loading';h.status.positionSecs=0;h.dispatch();await h.flush();expect(h.queueIndexRef.current).toBe(1);expect(h.engine.setState).toHaveBeenCalledWith('Connecting');expect(h.engine.setNativeExoEffectivePlaying).toHaveBeenCalledWith(false);expect(h.engine.setCurrentTimeSeconds).toHaveBeenCalledWith(0)
});
it.each([
 ['wrong event stable id',(h:ReturnType<typeof mount>)=>{h.event.mediaId='env:wrong';h.event.url=bUrl}],
 ['playlist echo',(h:ReturnType<typeof mount>)=>{h.event.reason=3}],
 ['seek echo',(h:ReturnType<typeof mount>)=>{h.event.reason=2}],
 ['malformed media id',(h:ReturnType<typeof mount>)=>{h.event.mediaId=42 as unknown as string}],
 ['missing AUTO reason',(h:ReturnType<typeof mount>)=>{h.event.reason=undefined}],
 ['pending JS ownership',(h:ReturnType<typeof mount>)=>{h.nav.current={atMs:Date.now(),envelopeId:'b'}}],
 ['remote role',(h:ReturnType<typeof mount>)=>{h.isConnectRemoteRef.current=true}],
 ['wrong live envelope',(h:ReturnType<typeof mount>)=>{h.status.envelopeId='c'}],
 ['wrong live URL',(h:ReturnType<typeof mount>)=>{h.status.currentUrl='content://fixture/other'}],
 ['wrong live native index',(h:ReturnType<typeof mount>)=>{h.status.queueIndex=0}],
 ['wrong live queue length',(h:ReturnType<typeof mount>)=>{h.status.queueLength=3}],
 ['wrong epoch',(h:ReturnType<typeof mount>)=>{h.status.queueEpoch='other'}],
 ['failed native status',(h:ReturnType<typeof mount>)=>{h.status.state='error';h.status.error='fixture'}],
 ['unavailable bridge',(h:ReturnType<typeof mount>)=>{h.status.available=false}],
 ['bad position',(h:ReturnType<typeof mount>)=>{h.status.positionSecs=NaN}],
 ['not native owner',(h:ReturnType<typeof mount>)=>{h.engine.nativeExoRef.current=false}],
 ['unknown owner',(h:ReturnType<typeof mount>)=>{h.engine.nativeAudiophileOwnerUnknownRef.current=true}],
 ['native owner overlap',(h:ReturnType<typeof mount>)=>{h.engine.nativeAudiophileRef.current=true}],
] as const)('%s rejects without index, persistence or native commands',async(_n,mutate)=>{
 const h=mount('.');mutate(h);h.dispatch();await h.flush();noCommit(h)
});
it('failed bridge promise does not commit',async()=>{const h=mount('.');h.engine.nativeExoPlaybackStatus.mockRejectedValueOnce(Error('fixture'));h.dispatch();await h.flush();noCommit(h)});
it.each(['generation','queue','role','native owner','owner epoch','request epoch','effect cleanup','new event'] as const)('stale %s while live status pending rejects without partial commit',async(which)=>{
 const h=mount('.');let finish!:(status:NativeExoPlaybackStatus)=>void;h.engine.nativeExoPlaybackStatus.mockImplementationOnce(()=>new Promise(r=>{finish=r}));h.dispatch();await h.flush();expect(h.engine.nativeExoPlaybackStatus).toHaveBeenCalledOnce();
 const saved=generation.current;
 if(which==='generation')generation.current++;
 if(which==='queue')h.playQueueRef.current=[...h.q];
 if(which==='role')h.connectRoleEpochRef.current++;
 if(which==='native owner')h.engine.nativeExoRef.current=false;
 if(which==='owner epoch')h.engine.nativeAudiophileOwnerEpochRef.current++;
 if(which==='request epoch')h.engine.restartRequestEpochRef.current++;
 if(which==='effect cleanup')h.cleanup();
 if(which==='new event')h.dispatch({...h.event,reason:3});
 finish(h.status);await h.flush();noCommit(h);generation.current=saved
});
it('duplicate transition for already committed item cannot advance twice',async()=>{const h=mount('.');h.dispatch();await h.flush();h.dispatch();await h.flush();expect(h.setQueueIndex).toHaveBeenCalledOnce();expect(h.engine.saveLastPlayIntent).toHaveBeenCalledOnce();expect(h.prime).toHaveBeenCalledOnce()});

it('legacy URL match still requires a live native status envelope identity',async()=>{
 const h=mount('.');h.event.mediaId=undefined;h.event.url=bUrl;h.status.currentUrl=bUrl;h.dispatch();await h.flush();expect(h.queueIndexRef.current).toBe(1);expect(h.engine.envelopeRef.current?.envelopeId).toBe('b');expect(h.engine.nativeExoSeek).not.toHaveBeenCalled();
});

it.each(['', '   '] as const)('unbound local queue epoch %j refuses before status and commits nothing',async(epoch)=>{
 const h=mount('.');h.engine.nativeQueueEpochRef.current=epoch;h.status.queueEpoch='unbound-other-epoch';
 h.dispatch();await h.flush();noCommit(h);expect(h.engine.nativeExoPlaybackStatus).not.toHaveBeenCalled()
});
it('missing status epoch cannot bind or adopt a locally known queue generation',async()=>{
 const h=mount('.');h.status.queueEpoch=undefined;h.dispatch();await h.flush();noCommit(h);expect(h.engine.nativeQueueEpochRef.current).toBe('epoch')
});
it.each(['available','wired'] as const)('malformed truthy status %s cannot authorise transition',async(key)=>{
 const h=mount('.');h.status[key]='false' as unknown as boolean;h.dispatch();await h.flush();noCommit(h)
});
