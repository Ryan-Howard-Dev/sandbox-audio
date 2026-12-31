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

describe('desktop Sandbox Server defaults across restart', () => {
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

  it('defaults a genuinely missing desktop server mode to anchor', async () => {
    const settings = await bootDesktop();
    expect(settings.loadSandboxServerMode()).toBe('anchor');
    expect(localStorage.getItem(BACKEND)).toBe(ANCHOR_URL);
    expect(settings.loadSandboxServerAutoStart()).toBe(true);
  });

  it('preserves an explicit locker-only choice after a fresh setup and restart', async () => {
    const first = await bootDesktop();
    first.saveOnboardingComplete(true);
    first.saveSandboxServerMode('off');
    expect(localStorage.getItem(BACKEND)).toBeNull();

    const restarted = await bootDesktop();
    expect(restarted.loadSandboxServerMode()).toBe('off');
    expect(restarted.loadSandboxServerAutoStart()).toBe(false);
    expect(localStorage.getItem(BACKEND)).toBeNull();
    expect(restarted.loadOnboardingComplete()).toBe(true);
    expect(restarted.shouldShowOnboardingWizard()).toBe(false);
  });

  it('does not interpret an existing unmarked off mode as missing', async () => {
    localStorage.setItem(MODE, 'off');
    localStorage.setItem(BACKEND, ANCHOR_URL);
    const settings = await bootDesktop();
    expect(settings.loadSandboxServerMode()).toBe('off');
    expect(localStorage.getItem(BACKEND)).toBeNull();
    expect(dispatch).not.toHaveBeenCalled();
  });

  it('preserves explicit remote mode and reconstructs its backend URL', async () => {
    const remote = 'http://192.0.2.10:3001';
    localStorage.setItem(MODE, 'remote');
    localStorage.setItem(REMOTE, remote);
    const settings = await bootDesktop();
    expect(settings.loadSandboxServerMode()).toBe('remote');
    expect(localStorage.getItem(BACKEND)).toBe(remote);
  });

  it('reconstructs the backend for an existing explicit anchor', async () => {
    localStorage.setItem(MODE, 'anchor');
    const settings = await bootDesktop();
    expect(settings.loadSandboxServerMode()).toBe('anchor');
    expect(localStorage.getItem(BACKEND)).toBe(ANCHOR_URL);
  });

  it('keeps the existing legacy marker without changing explicit off', async () => {
    localStorage.setItem(MODE, 'off');
    localStorage.setItem(LEGACY_MARKER, '1');
    localStorage.setItem(BACKEND, ANCHOR_URL);
    const settings = await bootDesktop();
    expect(settings.loadSandboxServerMode()).toBe('off');
    expect(localStorage.getItem(BACKEND)).toBeNull();
    expect(localStorage.getItem(LEGACY_MARKER)).toBe('1');
  });

  it('clears a stale effective backend for whitespace-only remote URL on restart', async () => {
    localStorage.setItem(MODE, 'remote');
    localStorage.setItem(REMOTE, '   ');
    localStorage.setItem(BACKEND, ANCHOR_URL);
    const settings = await bootDesktop();
    const { getTier34BaseUrl } = await import('./tier34/client');
    expect(settings.syncTier34BackendUrlFromServerMode()).toBeNull();
    expect(settings.loadSandboxServerMode()).toBe('remote');
    expect(localStorage.getItem(REMOTE)).toBe('   ');
    expect(localStorage.getItem(BACKEND)).toBeNull();
    expect(getTier34BaseUrl()).toBe('');
  });

  it('does not retain the anchor URL while entering an unconfigured remote mode', async () => {
    const settings = await bootDesktop();
    const { getTier34BaseUrl } = await import('./tier34/client');
    expect(getTier34BaseUrl()).toBe(ANCHOR_URL);
    settings.saveSandboxServerMode('remote');
    expect(settings.loadSandboxServerMode()).toBe('remote');
    expect(localStorage.getItem(BACKEND)).toBeNull();
    expect(getTier34BaseUrl()).toBe('');
  });

  it('clears the effective URL when the configured remote URL is removed', async () => {
    const remote = 'http://192.0.2.10:3001';
    localStorage.setItem(MODE, 'remote');
    localStorage.setItem(REMOTE, remote);
    const settings = await bootDesktop();
    const { getTier34BaseUrl } = await import('./tier34/client');
    expect(getTier34BaseUrl()).toBe(remote);
    settings.saveSandboxServerRemoteUrl('    ');
    expect(settings.loadSandboxServerMode()).toBe('remote');
    expect(localStorage.getItem(REMOTE)).toBe('');
    expect(localStorage.getItem(BACKEND)).toBeNull();
    expect(getTier34BaseUrl()).toBe('');
  });

  it('keeps the actual client aligned with valid trimmed remote, anchor and off modes', async () => {
    const remote = 'http://192.0.2.10:3001';
    localStorage.setItem(MODE, 'remote');
    localStorage.setItem(REMOTE, '  ' + remote + '  ');
    localStorage.setItem(BACKEND, ANCHOR_URL);
    const settings = await bootDesktop();
    const { getTier34BaseUrl } = await import('./tier34/client');
    expect(getTier34BaseUrl()).toBe(remote);
    settings.saveSandboxServerMode('anchor');
    expect(getTier34BaseUrl()).toBe(ANCHOR_URL);
    settings.saveSandboxServerMode('off');
    expect(getTier34BaseUrl()).toBe('');
  });

  it('clears stale local and session backend values for an unconfigured remote', async () => {
    localStorage.setItem(MODE, 'remote');
    localStorage.setItem(REMOTE, ' ');
    localStorage.setItem(BACKEND, ANCHOR_URL);
    localStorage.setItem('sandbox_data_persistence', 'false');
    const settings = await bootDesktop();
    const { getTier34BaseUrl } = await import('./tier34/client');
    sessionStorage.setItem(BACKEND, 'http://192.0.2.20:3001');
    expect(settings.syncTier34BackendUrlFromServerMode()).toBeNull();
    expect(localStorage.getItem(BACKEND)).toBeNull();
    expect(sessionStorage.getItem(BACKEND)).toBeNull();
    expect(getTier34BaseUrl()).toBe('');
  });

  it('does not reinterpret a temporarily unreadable explicit off mode as a missing desktop preference', async () => {
    localStorage.setItem(MODE, 'off');
    localStorage.setItem('sandbox_onboarding_complete', 'true');
    const get = localStorage.getItem.bind(localStorage);
    const deny = vi.spyOn(localStorage, 'getItem').mockImplementation(key => {
      if (key === MODE) throw new DOMException('Transient WebView preference read denial', 'SecurityError');
      return get(key);
    });
    try {
      const settings = await bootDesktop();
      expect(get(MODE)).toBe('off');
      expect(get(BACKEND)).toBeNull();
      expect(settings.loadSandboxServerMode()).toBe('off');
      expect(settings.loadSandboxServerAutoStart()).toBe(false);
      expect(dispatch).not.toHaveBeenCalled();
    } finally { deny.mockRestore(); }
    const restarted = await bootDesktop();
    expect(restarted.loadSandboxServerMode()).toBe('off');
    expect(restarted.loadOnboardingComplete()).toBe(true);
  });

  it('does not erase a configured backend when remote URL reading is temporarily denied', async () => {
    const remote = 'http://192.0.2.10:3001';
    localStorage.setItem(MODE, 'remote');
    localStorage.setItem(REMOTE, remote);
    localStorage.setItem(BACKEND, remote);
    const get = localStorage.getItem.bind(localStorage);
    const deny = vi.spyOn(localStorage, 'getItem').mockImplementation(key => {
      if (key === REMOTE) throw new DOMException('Transient remote read denial','SecurityError');
      return get(key);
    });
    try {
      const settings = await bootDesktop();
      expect(settings.syncTier34BackendUrlFromServerMode()).toBeNull();
      expect(get(BACKEND)).toBe(remote);
      expect(get(REMOTE)).toBe(remote);
    } finally { deny.mockRestore(); }
    const restarted = await bootDesktop();
    expect(restarted.loadSandboxServerMode()).toBe('remote');
    expect(localStorage.getItem(BACKEND)).toBe(remote);
  });

  it('does not auto-start the anchor when its explicit auto-start preference is temporarily unreadable', async () => {
    localStorage.setItem(MODE, 'anchor');
    localStorage.setItem('sandbox_server_auto_start','false');
    const get = localStorage.getItem.bind(localStorage);
    const deny = vi.spyOn(localStorage, 'getItem').mockImplementation(key => {
      if (key === 'sandbox_server_auto_start') throw new DOMException('Transient auto-start read denial','SecurityError');
      return get(key);
    });
    try {
      const settings = await bootDesktop();
      expect(settings.loadSandboxServerAutoStart()).toBe(false);
      expect(get('sandbox_server_auto_start')).toBe('false');
    } finally { deny.mockRestore(); }
  });

  it('does not write server settings on a non-desktop boot', async () => {
    const settings = await bootDesktop(false);
    expect(settings.loadSandboxServerMode()).toBe('off');
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(dispatch).not.toHaveBeenCalled();
  });
});
