/**
 * @vitest-environment node
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const { platform, unexpected, nativeInvoke } = vi.hoisted(() => ({
  platform: { tauri: true },
  unexpected: () => { throw new Error('Unrelated runtime dependency invoked'); },
  nativeInvoke: vi.fn(async()=>true),
}));

vi.mock('@tauri-apps/api/core',()=>({invoke:nativeInvoke}));
vi.mock('./platformEnv', () => ({
  isTauri: () => platform.tauri,
  isAndroid: () => false,
  isCapacitorNative: () => false,
  canHostSandboxServerAnchor: () => platform.tauri,
}));
vi.mock('./castPlatform', () => ({ getCastRuntime: unexpected }));
vi.mock('./networkPlayPolicy', () => ({ isWifiNetwork: unexpected }));
vi.mock('./androidNativePlaybackSettings', () => ({ loadAndroidNativePlaybackEnabled: unexpected }));
vi.mock('./hooks/mobileShellLayout', () => ({
  isNativeCapacitorNonTv: () => false,
  usesMobileShellLayout: () => false,
}));
vi.mock('./sonicPeqPresets', () => ({ normalizeSonicPeqPresetId: unexpected }));
vi.mock('./displaySanitize', () => ({ isCatalogPreviewUrl: unexpected }));
vi.mock('./playbackEngineSettings', () => ({ loadPlaybackEngineSettings: unexpected }));
vi.mock('./responseCache', () => ({ CACHE_KEYS: {}, readResponseCache: unexpected, writeResponseCache: unexpected }));

// Use the actual prefsStorage and firstRunStorage with the repository's Storage setup.
const MODE = 'sandbox_server_mode';
const BACKEND = 'sandbox_tier34_backend_url';
const REMOTE = 'sandbox_server_remote_url';
const LEGACY_MARKER = 'sandbox_desktop_anchor_v1';
const ANCHOR_URL = 'http://127.0.0.1:3001';
const dispatch = vi.fn(() => true);
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
const originalFetch = Object.getOwnPropertyDescriptor(globalThis,'fetch');

async function bootDesktop(tauri = true) {
  platform.tauri = tauri;
  // A fresh WebView/module lifetime keeps durable localStorage, not sessionStorage.
  sessionStorage.clear();
  vi.resetModules();
  const settings = await import('./sandboxSettings');
  settings.ensureDesktopSandboxDefaults();
  return settings;
}


describe('independent endpoint authority and actual transport boundaries', () => {
 beforeEach(()=>{localStorage.clear();sessionStorage.clear();dispatch.mockClear();nativeInvoke.mockClear();platform.tauri=true;vi.stubGlobal('window',{dispatchEvent:dispatch,setTimeout,clearTimeout});});
 afterEach(()=>{vi.restoreAllMocks();if(originalFetch)Object.defineProperty(globalThis,'fetch',originalFetch);if(originalWindow)Object.defineProperty(globalThis,'window',originalWindow);else Reflect.deleteProperty(globalThis,'window');});
 it('denied mode read leaves durable remote and no fetch or start invocation; restored access resumes exact remote',async()=>{
  const url='http://192.0.2.41:3001';localStorage.setItem(MODE,'remote');localStorage.setItem(REMOTE,url);localStorage.setItem(BACKEND,url);
  const fetchSpy=vi.fn(async(..._args: Parameters<typeof fetch>)=>new Response(JSON.stringify({ok:true}),{status:200}));vi.stubGlobal('fetch',fetchSpy);
  const prev=localStorage.getItem.bind(localStorage);const deny=vi.spyOn(localStorage,'getItem').mockImplementation(k=>{if(k===MODE)throw new DOMException('denied','SecurityError');return prev(k);});
  const settings=await bootDesktop();const client=await import('./tier34/client');const bridge=await import('./sandboxServerBridge');
  expect(await bridge.ensureTier34ForPlayback()).toBe(false);expect(await bridge.maybeAutoStartLocalSandboxServer()).toBe(false);expect(fetchSpy).not.toHaveBeenCalled();expect(nativeInvoke).not.toHaveBeenCalled();expect(prev(BACKEND)).toBe(url);
  deny.mockRestore();expect(settings.loadSandboxServerMode()).toBe('remote');expect(await bridge.ensureTier34ForPlayback()).toBe(true);expect(fetchSpy.mock.calls[0]?.[0]).toBe(url+'/health');expect(nativeInvoke).not.toHaveBeenCalled();expect(client.getTier34BaseUrl()).toBe(url);
 });
 it('denied removal cannot admit stale backend; denied canonical write rolls back both stores without queue loss/success event',async()=>{
  localStorage.setItem(MODE,'off');localStorage.setItem(BACKEND,ANCHOR_URL);localStorage.setItem('sandbox_last_queue','fixture-queue');sessionStorage.setItem('sandbox_last_queue','fixture-session-queue'); 
  const remove=localStorage.removeItem.bind(localStorage);const denial=vi.spyOn(localStorage,'removeItem').mockImplementation(k=>{if(k===BACKEND)throw new DOMException('denied','SecurityError');return remove(k);});
  const settings=await bootDesktop();const client=await import('./tier34/client');expect(client.getTier34BaseUrl()).toBe('');expect(localStorage.getItem(BACKEND)).toBe(ANCHOR_URL);denial.mockRestore();
  settings.ensureDesktopSandboxDefaults();expect(localStorage.getItem(BACKEND)).toBeNull();
  sessionStorage.setItem(REMOTE,'http://192.0.2.15:3001');dispatch.mockClear();
  const set=localStorage.setItem.bind(localStorage);const deny=vi.spyOn(localStorage,'setItem').mockImplementation((k,v)=>{if(k===MODE)throw new DOMException('denied','SecurityError');return set(k,v);});
  expect(settings.saveSandboxServerConfiguration('remote','http://192.0.2.16:3001')).toBe(false);
  expect(localStorage.getItem(MODE)).toBe('off');expect(localStorage.getItem(BACKEND)).toBeNull();expect(localStorage.getItem(REMOTE)).toBeNull();expect(sessionStorage.getItem(REMOTE)).toBe('http://192.0.2.15:3001');expect(localStorage.getItem('sandbox_last_queue')).toBe('fixture-queue');expect(dispatch).not.toHaveBeenCalled();deny.mockRestore();
 });
 it('explicit remote and anchor reconfiguration drives exact health endpoint, local start only after explicit anchor',async()=>{
  localStorage.setItem(MODE,'off');const settings=await bootDesktop();const client=await import('./tier34/client');const bridge=await import('./sandboxServerBridge');
  const f=vi.fn(async(..._args: Parameters<typeof fetch>)=>new Response(JSON.stringify({ok:true}),{status:200}));vi.stubGlobal('fetch',f);dispatch.mockClear();
  expect(client.saveTier34BackendUrl('http://192.0.2.61:3001')).toBe(true);expect(await bridge.ensureTier34ForPlayback()).toBe(true);expect(f.mock.calls[0]?.[0]).toBe('http://192.0.2.61:3001/health');expect(nativeInvoke).not.toHaveBeenCalled();
  expect(client.saveTier34BackendUrl('http://localhost:3001')).toBe(true);expect(settings.loadSandboxServerMode()).toBe('anchor');await bridge.startLocalSandboxServer();expect(nativeInvoke).toHaveBeenCalledExactlyOnceWith('start_local_server',undefined);expect(client.getTier34BaseUrl()).toBe(ANCHOR_URL);expect(dispatch).toHaveBeenCalledTimes(2);
 });
 it('non-desktop direct explicit endpoint remains selectable and emits success only on saved value',async()=>{
  await bootDesktop(false);const client=await import('./tier34/client');expect(client.saveTier34BackendUrl('https://fixture.example')).toBe(true);expect(client.getTier34BaseUrl()).toBe('https://fixture.example');dispatch.mockClear();
  const set=localStorage.setItem.bind(localStorage);const deny=vi.spyOn(localStorage,'setItem').mockImplementation((k,v)=>{if(k===BACKEND)throw new DOMException('denied','SecurityError');return set(k,v);});
  expect(client.saveTier34BackendUrl('https://new.fixture.example')).toBe(false);expect(client.getTier34BaseUrl()).toBe('https://fixture.example');expect(dispatch).not.toHaveBeenCalled();deny.mockRestore();
 });
 it('a committed off selection before deferred native import must not emit stale start IPC',async()=>{
  localStorage.setItem(MODE,'anchor');const settings=await bootDesktop();const bridge=await import('./sandboxServerBridge');
  const pending=bridge.startLocalSandboxServer();expect(settings.saveSandboxServerMode('off')).toBe(true);
  await pending.catch(()=>{});expect(settings.loadSandboxServerMode()).toBe('off');expect(nativeInvoke).not.toHaveBeenCalled();
 });
 it('remote A health response after explicit switch to remote B must not mark unprobed B reachable',async()=>{
  localStorage.setItem(MODE,'remote');localStorage.setItem(REMOTE,'http://192.0.2.71:3001');localStorage.setItem(BACKEND,'http://192.0.2.71:3001');
  const settings=await bootDesktop();const client=await import('./tier34/client');let release!: (r: Response)=>void;const fetchSpy=vi.fn((..._args: Parameters<typeof fetch>)=>new Promise<Response>(r=>release=r));vi.stubGlobal('fetch',fetchSpy);
  const pending=client.tier34HealthOk();expect(fetchSpy.mock.calls[0]?.[0]).toBe('http://192.0.2.71:3001/health');
  expect(settings.saveSandboxServerConfiguration('remote','http://192.0.2.72:3001')).toBe(true);release(new Response(JSON.stringify({ok:true}),{status:200}));
  const result=await pending; const cached=client.isServerReachableCached();console.log('stale health result',result,'effective',client.getTier34BaseUrl(),'cached',cached);expect.soft(result).toBe(false);expect(client.getTier34BaseUrl()).toBe('http://192.0.2.72:3001');expect.soft(cached).toBe(false);
 });

 it('anchor → off → anchor invalidates old import, while deliberate new start works',async()=>{
  localStorage.setItem(MODE,'anchor');const settings=await bootDesktop();const bridge=await import('./sandboxServerBridge');
  const pending=bridge.startLocalSandboxServer();
  expect(settings.saveSandboxServerMode('off')).toBe(true);expect(settings.saveSandboxServerMode('anchor')).toBe(true);
  await expect(pending).rejects.toThrow('changed before start');expect(nativeInvoke).not.toHaveBeenCalled();
  await bridge.startLocalSandboxServer();expect(nativeInvoke).toHaveBeenCalledExactlyOnceWith('start_local_server',undefined);
 });
 it('A → B → A invalidates both old health result and stale cache; new A probe admitted',async()=>{
  const a='http://192.0.2.81:3001', b='http://192.0.2.82:3001';
  localStorage.setItem(MODE,'remote');localStorage.setItem(REMOTE,a);localStorage.setItem(BACKEND,a);
  const settings=await bootDesktop();const client=await import('./tier34/client');
  const releases:((r:Response)=>void)[]=[];const fetchSpy=vi.fn((..._args: Parameters<typeof fetch>)=>new Promise<Response>(r=>releases.push(r)));vi.stubGlobal('fetch',fetchSpy);
  const stale=client.refreshTier34Reachability();expect(fetchSpy.mock.calls[0]?.[0]).toBe(a+'/health');
  expect(settings.saveSandboxServerConfiguration('remote',b)).toBe(true);expect(settings.saveSandboxServerConfiguration('remote',a)).toBe(true);
  const fresh=client.tier34HealthOk();expect(fetchSpy.mock.calls[1]?.[0]).toBe(a+'/health');
  releases[1](new Response(JSON.stringify({ok:true}),{status:200}));expect(await fresh).toBe(true);expect(client.isServerReachableCached()).toBe(true);
  releases[0](new Response(JSON.stringify({ok:false}),{status:200}));expect(await stale).toBe(false);expect(client.isServerReachableCached()).toBe(true);
  expect(settings.saveSandboxServerConfiguration('remote',b)).toBe(true);expect(settings.saveSandboxServerConfiguration('remote',a)).toBe(true);
  expect(client.isServerReachableCached()).toBe(false);
 });
 it('old health status never publishes service capabilities after selection changes; current status works',async()=>{
  const a='http://192.0.2.91:3001',b='http://192.0.2.92:3001';
  localStorage.setItem(MODE,'remote');localStorage.setItem(REMOTE,a);localStorage.setItem(BACKEND,a);
  const settings=await bootDesktop();const client=await import('./tier34/client');
  const releases:((r:Response)=>void)[]=[];vi.stubGlobal('fetch',vi.fn((..._args: Parameters<typeof fetch>)=>new Promise<Response>(r=>releases.push(r))));
  const old=client.tier34HealthStatus();expect(settings.saveSandboxServerConfiguration('remote',b)).toBe(true);
  releases[0](new Response(JSON.stringify({ok:true,meilisearch:true,ytdlp:true}),{status:200}));
  expect(await old).toEqual({ok:false});expect(client.isServerReachableCached()).toBe(false);
  const current=client.tier34HealthStatus();releases[1](new Response(JSON.stringify({ok:true,meilisearch:false,ytdlp:true}),{status:200}));
  expect(await current).toEqual({ok:true,meilisearch:false,ytdlp:true});expect(client.isServerReachableCached()).toBe(true);
 });
 it('autostart does not restart after off → anchor during old health failure',async()=>{
  localStorage.setItem(MODE,'anchor');localStorage.setItem('sandbox_server_auto_start','true');const settings=await bootDesktop();const bridge=await import('./sandboxServerBridge');
  let release!:(r:Response)=>void;const fetchSpy=vi.fn(async(..._args: Parameters<typeof fetch>)=>new Response(JSON.stringify({ok:true}),{status:200})).mockImplementationOnce((..._args: Parameters<typeof fetch>)=>new Promise<Response>(r=>release=r));vi.stubGlobal('fetch',fetchSpy);
  const pending=bridge.maybeAutoStartLocalSandboxServer();expect(settings.saveSandboxServerMode('off')).toBe(true);expect(settings.saveSandboxServerMode('anchor')).toBe(true);
  release(new Response(JSON.stringify({ok:false}),{status:200}));expect(await pending).toBe(false);expect(nativeInvoke).not.toHaveBeenCalled();
 });
 it('non-desktop direct A → B → A also invalidates prior probe and keeps fresh success',async()=>{
  await bootDesktop(false);const client=await import('./tier34/client');const a='https://a.fixture.example',b='https://b.fixture.example';
  expect(client.saveTier34BackendUrl(a)).toBe(true);
  const releases:((r:Response)=>void)[]=[];vi.stubGlobal('fetch',vi.fn((..._args: Parameters<typeof fetch>)=>new Promise<Response>(r=>releases.push(r))));
  const old=client.tier34HealthOk();expect(client.saveTier34BackendUrl(b)).toBe(true);expect(client.saveTier34BackendUrl(a)).toBe(true);
  releases[0](new Response(JSON.stringify({ok:true}),{status:200}));expect(await old).toBe(false);expect(client.isServerReachableCached()).toBe(false);
  const fresh=client.tier34HealthOk();releases[1](new Response(JSON.stringify({ok:true}),{status:200}));expect(await fresh).toBe(true);expect(client.isServerReachableCached()).toBe(true);
 });
 it('cross-window delivered storage events invalidate even unchanged final endpoint, unrelated keys do not',async()=>{
  localStorage.setItem(MODE,'anchor');const settings=await bootDesktop();const client=await import('./tier34/client');
  const listeners=new EventTarget();Object.assign(window,{addEventListener:listeners.addEventListener.bind(listeners)});
  const event=(key:string)=>{const e=new Event('storage');Object.defineProperty(e,'key',{value:key});listeners.dispatchEvent(e);};
  const currentEpoch=settings.getSandboxServerSelectionEpoch();client.noteTier34Reachable(true);expect(client.isServerReachableCached()).toBe(true);
  event('sandbox_last_queue');expect(settings.getSandboxServerSelectionEpoch()).toBe(currentEpoch);expect(client.isServerReachableCached()).toBe(true);
  event(BACKEND);event(BACKEND);expect(settings.getSandboxServerSelectionEpoch()).toBe(currentEpoch+2);expect(client.isServerReachableCached()).toBe(false);
 });
});
