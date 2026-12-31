/**
 * @vitest-environment node
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { platform, unexpected } = vi.hoisted(() => ({
  platform: { tauri: true },
  unexpected: () => { throw new Error('Unrelated runtime dependency invoked'); },
}));

vi.mock('./platformEnv', () => ({
  isTauri: () => platform.tauri,
  isAndroid: () => false,
  isCapacitorNative: () => false,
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

describe('independent desktop storage denial boundaries', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    dispatch.mockClear();
    platform.tauri = true;
    vi.stubGlobal('window', { dispatchEvent: dispatch });
  });

  afterEach(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });


  it('effective server endpoint fails closed on denied mode while durable URL is preserved', async () => {
    const remote = 'http://192.0.2.10:3001';
    localStorage.setItem(MODE, 'remote');
    localStorage.setItem(REMOTE, remote);
    localStorage.setItem(BACKEND, remote);
    const get = localStorage.getItem.bind(localStorage);
    const deny = vi.spyOn(localStorage, 'getItem').mockImplementation(key => {
      if (key === MODE) throw new DOMException('Fixture mode denied', 'SecurityError');
      return get(key);
    });
    try {
      const settings = await bootDesktop();
      const {getTier34BaseUrl}=await import('./tier34/client');
      const effective=getTier34BaseUrl();
      console.log('denied mode', settings.loadSandboxServerMode(), 'effective', effective, 'durable',get(BACKEND));
      expect(settings.loadSandboxServerMode()).toBe('off');
      expect(get(BACKEND)).toBe(remote);
      expect(effective).toBe('');
    } finally { deny.mockRestore(); }
  });

  it('explicit off startup survives denied backend removal and does not use stale backend', async () => {
    localStorage.setItem(MODE,'off');
    localStorage.setItem(BACKEND,ANCHOR_URL);
    const remove=localStorage.removeItem.bind(localStorage);
    const deny=vi.spyOn(localStorage,'removeItem').mockImplementation(key=>{
      if(key===BACKEND) throw new DOMException('Fixture removal denied','SecurityError');
      return remove(key);
    });
    try {
      let bootError='';
      const settings=await bootDesktop().catch(err=>{bootError=String(err);return null;});
      const {getTier34BaseUrl}=await import('./tier34/client');
      const effective=getTier34BaseUrl();
      console.log('off remove denied',bootError,'effective',effective,'durable',localStorage.getItem(BACKEND));
      expect(bootError).toBe('');
      expect(settings?.loadSandboxServerMode()).toBe('off');expect(effective).toBe('');
    } finally {deny.mockRestore();}
  });

  it('mode write denial neither erases persisted queue nor broadcasts successful mode change',async()=>{
    localStorage.setItem(MODE,'anchor');
    localStorage.setItem(BACKEND,ANCHOR_URL);
    localStorage.setItem('sandbox_last_queue','fixture persisted queue');
    const settings=await bootDesktop();
    dispatch.mockClear();
    const set=localStorage.setItem.bind(localStorage);
    const deny=vi.spyOn(localStorage,'setItem').mockImplementation((key,value)=>{
      if(key===MODE) throw new DOMException('Fixture write denied','SecurityError');
      return set(key,value);
    });
    try {
      settings.saveSandboxServerMode('off');
      console.log('mode write denied','durable mode',localStorage.getItem(MODE),'queue',localStorage.getItem('sandbox_last_queue'),'events',dispatch.mock.calls.length);
      expect(localStorage.getItem(MODE)).toBe('anchor');
      expect(localStorage.getItem('sandbox_last_queue')).toBe('fixture persisted queue');
      expect(dispatch).not.toHaveBeenCalled();
    } finally {deny.mockRestore();}
  });

  it('failed backend persistence must not report a newly synced anchor URL',async()=>{
    const remote='http://192.0.2.10:3001';
    localStorage.setItem(MODE,'anchor');localStorage.setItem(BACKEND,remote);
    const set=localStorage.setItem.bind(localStorage);
    const deny=vi.spyOn(localStorage,'setItem').mockImplementation((key,value)=>{
      if(key===BACKEND) throw new DOMException('Fixture backend write denied','SecurityError');
      return set(key,value);
    });
    try {
      const settings=await bootDesktop();
      const returned=settings.syncTier34BackendUrlFromServerMode();
      const {getTier34BaseUrl}=await import('./tier34/client');
      console.log('backend write denied','returned',returned,'stored',localStorage.getItem(BACKEND),'effective',getTier34BaseUrl());
      expect(localStorage.getItem(BACKEND)).toBe(remote);
      expect(returned).toBeNull();
    } finally {deny.mockRestore();}
  });
});
