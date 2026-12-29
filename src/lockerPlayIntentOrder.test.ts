import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'vitest';

const source = readFileSync(new URL('./sandboxLayer3.tsx', import.meta.url), 'utf8');
const intentSource = readFileSync(new URL('./playIntent.ts', import.meta.url), 'utf8');

// Actual extracted callbacks and generation functions. All slow boundaries, UI and native
// responses are fictional controlled doubles; this does not exercise React or ExoPlayer.
function deferred() {
  let resolve!: (value?: unknown) => void;
  const promise = new Promise<unknown>((r) => { resolve = r; });
  return { promise, resolve };
}
async function settle() { for (let i = 0; i < 20; i++) await Promise.resolve(); }
function harness(blockFirstMain = true) {
  const intentBody = stripTypeScriptTypes(intentSource.replace(/^import .*\n/m, '').replace(/^export /gm, ''));
  const intent = new Function('cancelYtDlpMobileResolve', intentBody +
    '\nreturn {beginPlayIntent,isPlayIntentCurrent,currentPlayGeneration,bumpPlayGeneration};')(() => Promise.resolve());
  const handlerStart = source.indexOf('      playLockerTrack: async');
  const handlerEnd = source.indexOf('      playPlaylistTrack: async', handlerStart);
  assert.ok(handlerStart >= 0 && handlerEnd > handlerStart);
  const handler = source.slice(handlerStart + '      playLockerTrack: '.length, handlerEnd).trim().replace(/,$/, '');
  const userStart = source.indexOf('    async (env: MediaEnvelope): Promise<boolean> => {', source.indexOf('  const handleLockerTrackPlay = useCallback('));
  const userEnd = source.indexOf('\n    },\n    [\n      audio,', userStart);
  assert.ok(userStart >= 0 && userEnd > userStart);
  const userHandler = source.slice(userStart, userEnd) + '\n    }';
  const mainStart = source.indexOf('  const handlePlayEnvelope = useCallback(');
  const mainEnd = source.indexOf('  const scheduleAutoSimilarRadio = useCallback(', mainStart);
  const mainText = source.slice(mainStart, mainEnd);
  const begin = 'const generation = beginPlayIntent(env.envelopeId);';
  const stale = 'const isStale = () => !isPlayIntentCurrent(generation, env.envelopeId);';
  const guard = 'if (isStale()) return reportLockerDecision(false);';
  for (const fragment of [begin, stale, guard]) assert.ok(mainText.includes(fragment));
  const mainBarrier = deferred();
  const mainCalls: string[] = [];
  const native = { envelopeId: '', url: '', playing: false };
  const simulatedMain = new Function('beginPlayIntent','isPlayIntentCurrent','mainBarrier','mainCalls','native',
    `return async function(env, _candidates, _options) {
      ${begin}
      ${stale}
      const reportLockerDecision = result => result;
      const call = mainCalls.length;
      mainCalls.push(env.envelopeId);
      if (call === 0) await mainBarrier;
      ${guard}
      native.envelopeId = env.envelopeId; native.url = env.url; native.playing = true;
      return true;
    }`)(intent.beginPlayIntent,intent.isPlayIntentCurrent,blockFirstMain?mainBarrier.promise:Promise.resolve(),mainCalls,native);
  const entries = [
    {id:'fixture-a',title:'Fixture A',artist:'Synthetic',albumName:'Synthetic Album',durationSeconds:3,url:'fixture://a'},
    {id:'fixture-b',title:'Fixture B',artist:'Synthetic',albumName:'Synthetic Album',durationSeconds:3,url:'fixture://b'},
    {id:'fixture-tone',title:'Locker Tone',artist:'Sandbox E2E',albumName:'Sandbox E2E Fixtures',durationSeconds:3,url:'fixture://tone'},
  ];
  const envelope = (index: number) => ({
    envelopeId:'local-'+entries[index].id,title:entries[index].title,artist:entries[index].artist,album:entries[index].albumName,
    sourceId:entries[index].id,url:entries[index].url,provider:'local-vault',transport:'element-src',
  });
  const gates: Array<{ release: () => void; id: string }> = [];
  const lookups: Array<{ release: () => void }> = [];
  const lookup = (title: string) => entries.find(x => x.title === title);
  let reacquires = 0;
  const deps = {
    ...intent,
    setHomeAwaitingUserResume: () => {},
    getLockerEntriesSnapshot: () => entries,
    findLockerEntryForTrack: lookup,
    findPlayableLockerEntryForTrack: async (title: string) => {
      const d=deferred();lookups.push({release:()=>d.resolve()});await d.promise;return lookup(title);
    },
    findLockerEntryForTrackIncludingHollow: lookup,
    ensureLockerPlayable: async (seed: { envelopeId: string; url: string }) => {
      const d=deferred();gates.push({release:()=>d.resolve(),id:seed.envelopeId});await d.promise;
      return {kind:'playable',envelope:seed};
    },
    attemptDeadLockerReacquire: async () => {reacquires++;},
    preserveTappedEnvelopeIdentity: (seed: object, resolved: object) => ({...seed,...resolved}),
    playEnvelopeRef: {current:simulatedMain},
    isE2eBridgeEnabled: () => false,
    formatE2eLockerPlayDecision: () => null,
    audioEnvelopeRef: {current:null},
    audioStateRef: {current:'Idle'},
    logE2e: () => {},
    seedLockerAlbumPlayQueue: (_snap: unknown,_album: string,_artist: string,id:string) => {
      const idx=entries.findIndex(e=>e.id===id);return {envs:[envelope(idx)],index:0};
    },
    logLockerQueueInstrumentation:()=>{},
    handlePlayEnvelope:simulatedMain,
    findHitCandidates:()=>[],
    primeLockerNativeQueueFrom:async()=>{},
    audio:{flushNativeExoEnqueueChain:async()=>{}},
  };
  function compile(code: string) {
    return new Function(...Object.keys(deps), 'return ('+stripTypeScriptTypes(code)+');')(...Object.values(deps));
  }
  const e2e=compile(handler),user=compile(userHandler);
  const invoke=(index:number,kind='e2e',album=true)=>kind==='user'?user(envelope(index)):e2e(entries[index].artist,entries[index].title,album?entries[index].albumName:undefined);
  return { intent, invoke, envelope, native, gates, lookups, mainCalls, releaseMain:()=>mainBarrier.resolve(),
    auto: (index:number)=>simulatedMain(envelope(index)), reacquires:()=>reacquires };
}
async function reversed(older:number,newer:number,kind='e2e'){
 const h=harness();
 const a=h.invoke(older,kind),b=h.invoke(newer,kind);assert.equal(h.gates.length,2);
 h.gates[1].release();await settle();
 assert.equal(h.mainCalls.length,1);
 h.gates[0].release();await settle();
 h.releaseMain();const result=await Promise.all([a,b]);
 return {result,ids:h.mainCalls,playing:h.native.envelopeId};
}
test('older same-fixture async admission must not make newest true native request return false',async()=>{
 const r=await reversed(2,2);
 assert.deepEqual(r,{result:[false,true],ids:['local-fixture-tone'],playing:'local-fixture-tone'});
});
test('older different-fixture lookup cannot overwrite latest requested media',async()=>{
 const r=await reversed(0,1);
 assert.deepEqual(r,{result:[false,true],ids:['local-fixture-b'],playing:'local-fixture-b'});
});
test('actual user Locker album-tap callback preserves latest admission order',async()=>{
 const r=await reversed(0,1,'user');
 assert.deepEqual(r,{result:[false,true],ids:['local-fixture-b'],playing:'local-fixture-b'});
});
test('legitimate newer already-dispatched action invalidates old completion, never reports false as true',async()=>{
 const h=harness();const a=h.invoke(0);h.gates[0].release();await settle();
 const b=h.invoke(1);h.gates[1].release();await settle();h.releaseMain();
 assert.deepEqual(await Promise.all([a,b]),[false,true]);assert.equal(h.native.envelopeId,'local-fixture-b');
});
test('explicit stop generation while lookup is pending prevents late dispatch',async()=>{
 const h=harness(false);const a=h.invoke(0);h.intent.bumpPlayGeneration();h.gates[0].release();
 assert.equal(await a,false);assert.deepEqual(h.mainCalls,[]);
});
test('later automatic navigation invalidates pending older Locker admission',async()=>{
 const h=harness(false);const a=h.invoke(0);assert.equal(await h.auto(1),true);h.gates[0].release();
 assert.equal(await a,false);assert.deepEqual(h.mainCalls,['local-fixture-b']);assert.equal(h.native.envelopeId,'local-fixture-b');
});
test('async fallback entry lookup cannot continue to Locker gate after newer request',async()=>{
 const h=harness(false);const a=h.invoke(0,'e2e',false);assert.equal(h.lookups.length,1);
 const b=h.invoke(1);h.gates[0].release();assert.equal(await b,true);
 h.lookups[0].release();await settle();
 // Release any wrongly admitted old gate so baseline also terminates deterministically.
 for(const g of h.gates.slice(1))g.release();
 assert.equal(await a,false);assert.equal(h.gates.length,1);assert.deepEqual(h.mainCalls,['local-fixture-b']);
});
