// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { initPlatformEnv } from './platformEnv';

const platform = vi.hoisted(() => ({ native: true }));
vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => platform.native,
    getPlatform: () => platform.native ? 'android' : 'web',
  },
}));
vi.mock('./tvDetection', () => ({ detectTVPlatform: () => false }));

const globalNames = ['navigator', 'window', 'document', 'caches'] as const;
const originalDescriptors = new Map(globalNames.map((name) => [
  name, Object.getOwnPropertyDescriptor(globalThis, name),
]));
function installGlobal(name: typeof globalNames[number], value: unknown) {
  Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
}

function fixture(options: { deniedGetter?: boolean; frozenRegister?: boolean } = {}) {
  const register = vi.fn(async () => undefined);
  const unregister = vi.fn(async () => true);
  const getRegistrations = vi.fn(async () => [{ unregister }]);
  const cacheKeys = vi.fn(async () => ['fixture-only']);
  const cacheDelete = vi.fn(async () => true);
  const worker = { register, getRegistrations };
  if (options.frozenRegister) {
    Object.defineProperty(worker, 'register', { configurable: false, writable: false, value: register });
  }
  const nav = { platform: 'Linux armv8', userAgent: 'Android Mobile' };
  Object.defineProperty(nav, 'serviceWorker', {
    get() {
      if (options.deniedGetter) throw new DOMException('Service worker denied', 'SecurityError');
      return worker;
    },
  });
  const dataset: Record<string, string> = {};
  installGlobal('navigator', nav);
  installGlobal('window', {});
  installGlobal('document', { documentElement: { dataset } });
  installGlobal('caches', { keys: cacheKeys, delete: cacheDelete });
  return { worker, register, unregister, getRegistrations, cacheKeys, cacheDelete, dataset };
}
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('native service-worker housekeeping never blocks platform bootstrap', () => {
  let warn: { mockRestore: () => void };
  beforeEach(() => {
    platform.native = true;
    warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    warn.mockRestore();
    for (const [name, descriptor] of originalDescriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });

  it('blocks native registration and completes normal stale-cache housekeeping', async () => {
    const f = fixture();
    expect(initPlatformEnv()).toBe('android');
    expect(f.dataset.platform).toBe('android');
    await expect(f.worker.register()).rejects.toMatchObject({ name: 'AbortError' });
    await settle();
    expect(f.unregister).toHaveBeenCalledTimes(1);
    expect(f.cacheDelete).toHaveBeenCalledWith('fixture-only');
    expect(warn).not.toHaveBeenCalled();
  });

  it('continues bootstrap and warns when the service-worker getter is denied', async () => {
    const f = fixture({ deniedGetter: true });
    expect(initPlatformEnv()).toBe('android');
    expect(f.dataset.platform).toBe('android');
    await settle();
    expect(f.getRegistrations).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('warns when registration cannot be overridden and still runs available housekeeping', async () => {
    const f = fixture({ frozenRegister: true });
    expect(initPlatformEnv()).toBe('android');
    expect(f.worker.register).toBe(f.register);
    await settle();
    expect(f.unregister).toHaveBeenCalledTimes(1);
    expect(f.cacheDelete).toHaveBeenCalledWith('fixture-only');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('continues bootstrap when querying registrations throws synchronously', async () => {
    const f = fixture();
    f.getRegistrations.mockImplementation(() => { throw new Error('registration lookup denied'); });
    expect(initPlatformEnv()).toBe('android');
    await settle();
    expect(f.cacheDelete).toHaveBeenCalledWith('fixture-only');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it.each(['getRegistrations', 'unregister', 'cacheKeys', 'cacheDelete'] as const)(
    'handles rejected %s housekeeping without aborting bootstrap',
    async (operation) => {
      const f = fixture();
      f[operation].mockRejectedValue(new Error('housekeeping denied'));
      expect(initPlatformEnv()).toBe('android');
      expect(f.dataset.platform).toBe('android');
      await settle();
      expect(warn).toHaveBeenCalledTimes(1);
    },
  );

  it('handles a synchronously denied CacheStorage getter', async () => {
    const f = fixture();
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      get() { throw new DOMException('CacheStorage denied', 'SecurityError'); },
    });
    expect(initPlatformEnv()).toBe('android');
    await settle();
    expect(f.unregister).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('does not override registration or clear caches for the web app', async () => {
    platform.native = false;
    const f = fixture();
    expect(initPlatformEnv()).toBe('web');
    expect(f.worker.register).toBe(f.register);
    await settle();
    expect(f.getRegistrations).not.toHaveBeenCalled();
    expect(f.cacheKeys).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});
