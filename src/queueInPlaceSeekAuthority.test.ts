// @vitest-environment jsdom
import {beforeEach,describe,expect,it,vi} from 'vitest';
import ts from 'typescript';
import fs from 'node:fs';
import type {MediaEnvelope} from './sandboxLayer1';
import * as queueNav from './queueNavigation';
import {tryQueueInPlaceSeek} from './play/playTapFastPath';
import {computeSkipBackIndex} from './play/queueAdvancePolicy';
import {computeNextQueueIndexWithUpNext,loadSovereignUpNextSettings} from './sovereignUpNext';
import {usesIntervalSeekTransport} from './spokenWordPlayback';
import {loadPodcastSeekIntervalSeconds} from './podcastSettings';
import {isPodcastEnvelopeId} from './podcastStorage';
const cache=vi.hoisted(()=>new Map<string,MediaEnvelope>());
vi.mock('./trackPrefetch',()=>({getSyncCachedPlayable:(env:MediaEnvelope)=>cache.get(env.envelopeId)??null}));
beforeEach(()=>{cache.clear();localStorage.clear()});
const url='https://fixture.invalid/full-album';
const foreign='https://fixture.invalid/unrelated';
const t=(id:string,d=100,u=url,album='Album',artist='Artist',releaseYear?:string):MediaEnvelope=>({envelopeId:id,title:id,artist,album,url:u,durationSeconds:d,provider:'local-vault',transport:'element-src',sourceId:id,releaseYear});
const pure=(q:MediaEnvelope[],i:number,j:number,stream=300,live=q[i])=>tryQueueInPlaceSeek({
 playQueue:q,queueIndex:i,targetQueueIdx:j,currentUrl:live?.url??'',activeEnvelope:live??null,streamDurationSeconds:stream,envelopeDurationSeconds:live?.durationSeconds??0,
});
const album=[t('a',100),t('b',110),t('c',90)];
// Parse and compile the exact callback bodies once at test collection. The timed tests
// exercise only the callback/port behavior; no repeated large AST parse under cloud load.
const source=ts.createSourceFile('src/sandboxLayer3.tsx',fs.readFileSync('src/sandboxLayer3.tsx','utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
const sourceCallbacks=new Map<string,ts.ArrowFunction>();
function walkCallbacks(n:ts.Node){
 if(ts.isVariableDeclaration(n)&&['skipForward','skipBack'].includes(n.name.getText(source))&&n.initializer&&ts.isCallExpression(n.initializer)&&n.initializer.arguments[0]&&ts.isArrowFunction(n.initializer.arguments[0])){
  const name=n.name.getText(source);if(sourceCallbacks.has(name))throw Error('Duplicate callback '+name);sourceCallbacks.set(name,n.initializer.arguments[0]);
 }
 ts.forEachChild(n,walkCallbacks);
}
walkCallbacks(source);
const scopeNames=['audio','playQueue','queueIndex','isConnectRemoteRef','connectRoleEpochRef','sendConnectCommand','usesIntervalSeekTransport','loadPodcastSeekIntervalSeconds','computeSkipBackIndex',...Object.keys(queueNav),'tryQueueInPlaceSeek','computeNextQueueIndexWithUpNext','loadSovereignUpNextSettings','repeatMode','shuffleOn','setQueueIndex','handlePlayEnvelope','findHitCandidates','syncThumbsFromFeedback','adoptInPlaceQueueTrack','lastSkipOutcomeRef','sovereignUpNextPodcastCountRef','isPodcastEnvelopeId','logE2e'];
const factories=new Map<string,Function>();
for(const name of ['skipForward','skipBack']){
 const body=sourceCallbacks.get(name);if(!body)throw Error('Missing actual callback '+name);
 const js=ts.transpileModule('const extracted=()=>'+body.body.getText(source),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
 factories.set(name,new Function(...scopeNames,js+';return extracted;'));
}
function extract(name:string,scope:Record<string,unknown>){
 const factory=factories.get(name);if(!factory)throw Error('Missing factory '+name);
 return factory(...scopeNames.map(k=>scope[k])) as ()=>void;
}
function harness(q:MediaEnvelope[],i:number,stream=300,live=q[i]){
 const audio={envelope:live,currentTimeSeconds:1,streamDurationSeconds:stream,durationSeconds:live?.durationSeconds??0,state:'Playing',seek:vi.fn(),cancelPendingStreamRestart:vi.fn(),restartCurrentStream:vi.fn()};
 const setQueueIndex=vi.fn(),handlePlayEnvelope=vi.fn(),adoptInPlaceQueueTrack=vi.fn(()=>true),sendConnectCommand=vi.fn(),lastSkipOutcomeRef={current:''};
 const scope={audio,playQueue:q,queueIndex:i,isConnectRemoteRef:{current:false},connectRoleEpochRef:{current:0},sendConnectCommand,usesIntervalSeekTransport,loadPodcastSeekIntervalSeconds,computeSkipBackIndex,...queueNav,tryQueueInPlaceSeek,computeNextQueueIndexWithUpNext,loadSovereignUpNextSettings,repeatMode:'none',shuffleOn:false,setQueueIndex,handlePlayEnvelope,findHitCandidates:()=>[],syncThumbsFromFeedback:vi.fn(),adoptInPlaceQueueTrack,lastSkipOutcomeRef,sovereignUpNextPodcastCountRef:{current:0},isPodcastEnvelopeId,logE2e:vi.fn()};
 return {forward:extract('skipForward',scope),back:extract('skipBack',scope),adoptInPlaceQueueTrack,handlePlayEnvelope,setQueueIndex,audio,lastSkipOutcomeRef};
}
describe('in-place seek authority and existing exact caller routes',()=>{
 it('preserves actual full album forward/back offset',()=>{expect(pure(album,0,1)).toBe(100);expect(pure(album,2,1)).toBe(100);expect(pure(album,1,0)).toBe(0)});
 it('preserves known existing incomplete prefix-zero same album semantics',()=>{expect(pure(album.slice(0,2),0,1,3297)).toBe(100)});
 it('foreign prefix cannot contribute to local stream time',()=>{const q=[t('foreign',60,foreign,'Unrelated'),...album];expect(pure(q,1,2)).toBe(100)});
 it('mixed album identity with same URL does not grant in-place adoption',()=>expect(pure([t('a'),t('x',110,url,'Other')],0,1,210)).toBeNull());
 it('distinct known release years do not share offsets solely by URL',()=>expect(pure([t('a',100,url,'Album','Artist','1990'),t('b',110,url,'Album','Artist','2020')],0,1,210)).toBeNull());
 it('different artist same URL cannot adopt',()=>expect(pure([t('a'),t('x',110,url,'Album','Other')],0,1,210)).toBeNull());
 it('foreign stream gap between shared URL entries cannot adopt',()=>expect(pure([t('a'),t('x',20,foreign),t('b',110)],0,2,210)).toBeNull());
 it('foreign current queue URL cannot grant target shared URL adoption',()=>expect(pure([t('x',100,foreign),t('b',110)],0,1,210,t('active',100,url))).toBeNull());
 it('foreign prefix with incomplete file coverage cannot invent offset',()=>expect(pure([t('foreign',60,foreign,'Other'),...album],1,2,3297)).toBeNull());
 it('duplicate track identity cannot assign two offsets',()=>expect(pure([t('a'),t('a',110)],0,1,210)).toBeNull());
 it('unknown/nonpositive/nonfinite duration cannot assign an offset',()=>{for(const d of [0,-1,NaN,Infinity])expect(pure([t('a',d),t('b',110)],0,1,210)).toBeNull()});
 it('candidate target segment past the measured stream cannot adopt',()=>expect(pure(album,0,2,150)).toBeNull());
 it('different resolved cache URL on current item refuses despite original URL',()=>{cache.set('a',t('a',100,foreign));expect(pure(album,0,1)).toBeNull()});
 it('actual skipForward chooses a 100 second stream offset not global 160',()=>{const q=[t('foreign',60,foreign,'Other'),...album],h=harness(q,1);h.forward();expect(h.adoptInPlaceQueueTrack).toHaveBeenCalledWith(q[2],100);expect(h.handlePlayEnvelope).not.toHaveBeenCalled()});
 it('actual skipBack on complete group chooses local first offset zero',()=>{const q=[t('foreign',60,foreign,'Other'),...album],h=harness(q,2);h.back();expect(h.adoptInPlaceQueueTrack).toHaveBeenCalledWith(q[1],0);expect(h.handlePlayEnvelope).not.toHaveBeenCalled()});
 it('actual skipForward mixed release falls back to ordinary resolver',()=>{const q=[t('a'),t('x',110,url,'Other')],h=harness(q,0,210);h.forward();expect(h.adoptInPlaceQueueTrack).not.toHaveBeenCalled();expect(h.handlePlayEnvelope).toHaveBeenCalledWith(q[1],[],{preservePlayQueue:true})});
 it('actual skipBack mixed release falls back to ordinary resolver',()=>{const q=[t('a'),t('x',110,url,'Other')],h=harness(q,1,210);h.back();expect(h.adoptInPlaceQueueTrack).not.toHaveBeenCalled();expect(h.handlePlayEnvelope).toHaveBeenCalledWith(q[0],[])});
 it('actual skipForward preserves legitimate existing album',()=>{const h=harness(album,0);h.forward();expect(h.adoptInPlaceQueueTrack).toHaveBeenCalledWith(album[1],100)});
 it('foreign active ID on same URL refuses actual next and previous route',()=>{const h=harness(album,1,300,t('stale',110));h.forward();h.back();expect(h.adoptInPlaceQueueTrack).not.toHaveBeenCalled();expect(h.handlePlayEnvelope).toHaveBeenCalledTimes(2)});
 it('exact active album mismatch refuses despite matching ID and URL',()=>expect(pure(album,0,1,300,t('a',100,url,'Foreign'))).toBeNull());
 it('resolved cached album URLs with exact identities retain offsets',()=>{const q=album.map(x=>({...x,url:''}));for(const x of album)cache.set(x.envelopeId,x);expect(pure(q,0,1,300,album[0])).toBe(100)});
 it('foreign cache envelope identity refuses in-place target',()=>{cache.set('b',t('other',110));expect(pure(album,0,1)).toBeNull()});
 it('mixed media must not use album adoption offsets',()=>expect(pure([t('a'),t('podcast:episode',110)],0,1,210)).toBeNull());
 it('unknown active stream duration holds instead of assigning a file clock',()=>expect(pure(album,0,1,0)).toBeNull());
 it('mixed queue suffix + incomplete album coverage holds',()=>expect(pure([...album,t('foreign',60,foreign)],0,1,3297)).toBeNull());
 it('complete group with foreign suffix preserves local offset',()=>expect(pure([...album,t('foreign',60,foreign)],0,1,300)).toBe(100));

});
