import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { MediaEnvelope } from './sandboxLayer1';
const native=vi.hoisted(()=>({value:false}));
const tier=vi.hoisted(()=>({base:'',lan:'',reachable:false}));
vi.mock('./platformEnv',()=>({isCapacitorNative:()=>native.value}));
vi.mock('./tier34/client',()=>({getTier34BaseUrl:()=>tier.base,getTier34LanBaseUrl:()=>tier.lan,isTier34ReachableCached:()=>tier.reachable}));
vi.mock('./streamCache',()=>({getStreamCacheEnvelope:vi.fn(async()=>null)}));
vi.mock('@capacitor/core',()=>({Capacitor:{getPlatform:()=>native.value?'android':'web'}}));
vi.mock('./androidNativePlayback',()=>({NativeExoPlayback:{localStreamProxyUrl:vi.fn()}}));
import { ensureAbsolutePodcastStreamUrl,hasPlayablePodcastStreamUrl,resolvePodcastEnvelopeForPlayback } from './podcastPlayback';
const origin='http://127.0.0.1:53483';
const silent=origin+'/fixture/silence.wav';
const env=(url:string):MediaEnvelope=>({envelopeId:'podcast:qa-feed:qa-episode',title:'A quiet opening',artist:'Quiet Field Notes',url,durationSeconds:30,provider:'stream-cache',transport:'element-src',sourceId:'qa-episode'});
const proxy=(url:string)=>origin+'/api/podcast-audio-proxy?url='+encodeURIComponent(url);
beforeEach(()=>{native.value=false;tier.base='';tier.lan='';tier.reachable=false;vi.stubGlobal('window',{location:{origin}})});
describe('web podcast resolver relative output',()=>{
 it('reproduces the actual R6 synthetic paused-restore enclosure and admits exact same-origin proxy',async()=>{
  expect((await resolvePodcastEnvelopeForPlayback(env(silent))).url).toBe(proxy(silent));
 });
 it('preserves the existing direct fallback for a relative same-origin input without double wrapping',()=>{
  expect(ensureAbsolutePodcastStreamUrl('/api/podcast-audio-proxy?url='+encodeURIComponent(silent))).toBe(silent);
 });
 it('does not regress native direct URL or unwrap native local proxy',()=>{
  native.value=true;
  const direct='https://example.invalid/episode.wav';
  expect(ensureAbsolutePodcastStreamUrl(direct)).toBe(direct);
  expect(ensureAbsolutePodcastStreamUrl(proxy(direct))).toBe(direct);
 });
 it('keeps configured reachable Tier34 absolute proxy',()=>{
  tier.base='https://tier.invalid';tier.reachable=true;
  expect(ensureAbsolutePodcastStreamUrl(silent)).toBe(tier.base+'/api/proxy/stream?url='+encodeURIComponent(silent));
 });
 const mirror='/api/locker/blob/'+'a'.repeat(64);
 it('preserves the actual legacy relative mirror blob on configured LAN',async()=>{
  tier.base='https://tier.invalid';tier.lan='http://192.168.1.10:3001';
  expect((await resolvePodcastEnvelopeForPlayback(env(mirror))).url).toBe(tier.lan+mirror);
 });
 it('admits the exact relative mirrored envelope at the shell preflight',()=>{
  tier.base='https://tier.invalid';tier.lan='http://192.168.1.10:3001';
  expect(hasPlayablePodcastStreamUrl(env(mirror))).toBe(true);
  expect(hasPlayablePodcastStreamUrl(env(mirror+'/extra'))).toBe(false);
 });
 it('preserves native non-HTTP Capacitor page proxy wrappers',()=>{
  native.value=true;vi.stubGlobal('window',{location:{origin:'capacitor://localhost'}});
  const direct='https://example.invalid/episode.wav';
  const rel='/api/podcast-audio-proxy?url='+encodeURIComponent(direct);
  expect(ensureAbsolutePodcastStreamUrl(rel)).toBe(direct);
  expect(ensureAbsolutePodcastStreamUrl('capacitor://localhost'+rel)).toBe(direct);
  expect(()=>ensureAbsolutePodcastStreamUrl('capacitor://evil'+rel)).toThrow();
 });
 it('preserves the same mirror blob on the configured server without a LAN alias',async()=>{
  tier.base='https://tier.invalid';
  expect((await resolvePodcastEnvelopeForPlayback(env(mirror))).url).toBe(tier.base+mirror);
 });
 it('preserves a native mirrored stream and its configured LAN path',async()=>{
  native.value=true;tier.base='https://tier.invalid';tier.lan='http://192.168.1.10:3001';
  expect((await resolvePodcastEnvelopeForPlayback(env(mirror))).url).toBe(tier.lan+mirror);
 });
 it.each(['/api/locker/blob/'+('a'.repeat(63)),'/api/locker/blob/'+('a'.repeat(64))+'/extra','https://evil.invalid/api/locker/blob/'+('a'.repeat(64))])('rejects malformed/untrusted mirror route %s',async url=>{
  tier.base='https://tier.invalid';tier.lan='http://192.168.1.10:3001';
  await expect(resolvePodcastEnvelopeForPlayback(env(url))).rejects.toThrow();
 });
 it.each(['javascript:alert(1)','data:audio/wav,not-a-stream','//example.invalid/episode.wav','https://user:pass@example.invalid/ep.wav','/api/podcast-audio-proxy/extra?url='+encodeURIComponent(silent),'/api/podcast-audio-proxy?url='+encodeURIComponent('javascript:alert(1)'),'/api/podcast-audio-proxy?url='+encodeURIComponent('//example.invalid/ep.wav'),'https://evil.invalid/api/podcast-audio-proxy?url='+encodeURIComponent('data:text/html,test'),'https://evil.invalid/api/podcast-audio-proxy?url='+encodeURIComponent(silent),'/api/podcast-audio-proxy?url='+encodeURIComponent(silent)+'&url='+encodeURIComponent(silent)])('rejects unsafe or ambiguous %s',async url=>{
  await expect(resolvePodcastEnvelopeForPlayback(env(url))).rejects.toThrow();
 });
});
