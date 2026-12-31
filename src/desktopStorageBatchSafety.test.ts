/**
 * @vitest-environment node
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

const { platform, unexpected, nativeInvoke } = vi.hoisted(() => ({
  platform: { tauri: true },
  unexpected: () => { throw new Error('Unrelated runtime dependency invoked'); },
  nativeInvoke: vi.fn(async()=>{throw Error('Native IPC must not be invoked');}),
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

async function bootDesktop(tauri = true) {
  platform.tauri = tauri;
  // A fresh WebView/module lifetime keeps durable localStorage, not sessionStorage.
  sessionStorage.clear();
  vi.resetModules();
  const settings = await import('./sandboxSettings');
  settings.ensureDesktopSandboxDefaults();
  return settings;
}

describe('verified desktop preference batch and network admission', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    dispatch.mockClear();nativeInvoke.mockClear();
    platform.tauri = true;
    vi.stubGlobal('window', { dispatchEvent: dispatch });
  });

  afterEach(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });



  it('rolls back derived and canonical prefs when the remote write is denied, no success event', async()=>{
    const oldRemote='http://192.0.2.10:3001', next='http://192.0.2.20:3001';
    localStorage.setItem(MODE,'anchor');localStorage.setItem(REMOTE,oldRemote);localStorage.setItem(BACKEND,ANCHOR_URL);
    sessionStorage.setItem(REMOTE,'http://192.0.2.99:3001');
    // Boot intentionally clears session mirrors. Reinsert after boot to exercise rollback.
    const settings=await bootDesktop();sessionStorage.setItem(REMOTE,'http://192.0.2.99:3001');
    dispatch.mockClear();
    const set=localStorage.setItem.bind(localStorage);
    const deny=vi.spyOn(localStorage,'setItem').mockImplementation((k,v)=>{if(k===REMOTE&&v===next)throw new DOMException('fixture remote denied','SecurityError');return set(k,v);});
    try{
      expect(settings.saveSandboxServerConfiguration('remote',next)).toBe(false);
      expect(localStorage.getItem(MODE)).toBe('anchor');expect(localStorage.getItem(REMOTE)).toBe(oldRemote);expect(localStorage.getItem(BACKEND)).toBe(ANCHOR_URL);
      expect(sessionStorage.getItem(REMOTE)).toBe('http://192.0.2.99:3001');expect(dispatch).not.toHaveBeenCalled();
    }finally{deny.mockRestore();}
  });
  it('rejects a silent no-op canonical mode write and rolls back generated backend',async()=>{
    localStorage.setItem(MODE,'off');const settings=await bootDesktop();dispatch.mockClear();
    const set=localStorage.setItem.bind(localStorage);
    const deny=vi.spyOn(localStorage,'setItem').mockImplementation((k,v)=>{if(k!==MODE)return set(k,v);});
    try{
      expect(settings.saveSandboxServerMode('anchor')).toBe(false);
      expect(localStorage.getItem(MODE)).toBe('off');expect(localStorage.getItem(BACKEND)).toBeNull();expect(dispatch).not.toHaveBeenCalled();
      expect(settings.getSandboxServerEndpointChecked()).toBeNull();
    }finally{deny.mockRestore();}
  });
  it('an inaccessible derived backend rejects automatic server admission and never probes network',async()=>{
    localStorage.setItem(MODE,'anchor');localStorage.setItem('sandbox_server_auto_start','true');
    const read=localStorage.getItem.bind(localStorage);
    const deny=vi.spyOn(localStorage,'getItem').mockImplementation(k=>{if(k===BACKEND)throw new DOMException('fixture backend read denied','SecurityError');return read(k);});
    const fetchSpy=vi.fn(async()=>{throw Error('network must not be called');});const oldFetch=Object.getOwnPropertyDescriptor(globalThis,'fetch');Object.defineProperty(globalThis,'fetch',{configurable:true,writable:true,value:fetchSpy});
    try{
      const settings=await bootDesktop();
      expect(settings.getSandboxServerEndpointChecked()).toBeNull();
      const {maybeAutoStartLocalSandboxServer,ensureTier34ForPlayback}=await import('./sandboxServerBridge');
      expect(await maybeAutoStartLocalSandboxServer()).toBe(false);
      expect(await ensureTier34ForPlayback()).toBe(false);
      expect(fetchSpy).not.toHaveBeenCalled();expect(nativeInvoke).not.toHaveBeenCalled();expect(dispatch).not.toHaveBeenCalled();
    }finally{deny.mockRestore();if(oldFetch)Object.defineProperty(globalThis,'fetch',oldFetch);else Reflect.deleteProperty(globalThis,'fetch');}
  });
  it('corrupt stored mode and denied persistence policy do not synthesize an anchor choice',async()=>{
    localStorage.setItem(MODE,'unexpected');localStorage.setItem(BACKEND,ANCHOR_URL);
    const settings=await bootDesktop();expect(settings.loadSandboxServerMode()).toBe('off');
    expect(settings.getSandboxServerEndpointChecked()).toBeNull();expect(localStorage.getItem(MODE)).toBe('unexpected');
    const read=localStorage.getItem.bind(localStorage);
    const deny=vi.spyOn(localStorage,'getItem').mockImplementation(k=>{if(k==='sandbox_data_persistence')throw new DOMException('fixture policy read denied','SecurityError');return read(k);});
    try{
      expect(settings.saveSandboxServerMode('anchor')).toBe(false);expect(settings.loadSandboxServerMode()).toBe('off');expect(settings.getSandboxServerEndpointChecked()).toBeNull();
    }finally{deny.mockRestore();}
  });
  it('explicit advanced desktop URL remains usable through canonical remote choice, off remains inactive',async()=>{
    localStorage.setItem(MODE,'off');const settings=await bootDesktop();const {saveTier34BackendUrl,getTier34BaseUrl}=await import('./tier34/client');
    const remote='http://192.0.2.10:3001';
    expect(getTier34BaseUrl()).toBe('');expect(saveTier34BackendUrl(remote)).toBe(true);
    expect(settings.loadSandboxServerMode()).toBe('remote');expect(localStorage.getItem(REMOTE)).toBe(remote);expect(getTier34BaseUrl()).toBe(remote);
    expect(settings.saveSandboxServerMode('off')).toBe(true);expect(getTier34BaseUrl()).toBe('');
    expect(saveTier34BackendUrl('http://localhost:3001/')).toBe(true);
    expect(settings.loadSandboxServerMode()).toBe('anchor');expect(getTier34BaseUrl()).toBe(ANCHOR_URL);
  });
  it('direct desktop setup consumers use verified configuration and expose save failure rather than optimistic completion',()=>{
    const source=(name:string)=>readFileSync(new URL(name,import.meta.url),'utf8');
    const wizard=source('./components/ConnectSetupWizard.tsx');
    expect(wizard.match(/if \(!saveTier34BackendUrl\(backendUrl\.trim\(\)\)\)/g)).toHaveLength(3);
    expect(wizard).not.toContain('prefsSetItem(TIER34_BACKEND_KEY');
    expect(wizard).toContain("setUrlError(translate('onboarding.finish.saveFailed', lang))");
    const discovery=source('./components/ServerDiscovery.tsx');
    expect(discovery).toContain('if (!saveSandboxServerConfiguration(sandboxMode, nextUrl))');
    expect(discovery).toContain('role="alert"');
    const setup=source('./components/ServerSetup.tsx');
    expect(setup).toContain("if (!saveSandboxServerMode('off'))");
    const main=source('./main.tsx');
    expect(main).toContain("safeBoot('ensureDesktopSandboxDefaults'");
  });
  it('attempts known-preimage rollback even if post-write readback becomes denied, and blocks routing until verified retry',async()=>{
    localStorage.setItem(MODE,'off');const settings=await bootDesktop();dispatch.mockClear();
    const set=localStorage.setItem.bind(localStorage), get=localStorage.getItem.bind(localStorage);
    let denied=false;
    const write=vi.spyOn(localStorage,'setItem').mockImplementation((k,v)=>{set(k,v);if(k===MODE&&v==='anchor')denied=true;});
    const read=vi.spyOn(localStorage,'getItem').mockImplementation(k=>{if(denied&&k===MODE)throw new DOMException('fixture readback denied','SecurityError');return get(k);});
    try{
      expect(settings.saveSandboxServerMode('anchor')).toBe(false);
      expect(get(MODE)).toBe('off');expect(get(BACKEND)).toBeNull();expect(dispatch).not.toHaveBeenCalled();
      expect(settings.getSandboxServerEndpointChecked()).toBeNull();
    }finally{read.mockRestore();write.mockRestore();}
    expect(settings.getSandboxServerEndpointChecked()).toBeNull();
    expect(settings.saveSandboxServerMode('anchor')).toBe(true);expect(settings.getSandboxServerEndpointChecked()).toBe(ANCHOR_URL);
  });
});
