import { afterEach, describe, expect, it, vi } from 'vitest';
import { getNetworkPlayPolicy, isCellularNetwork, isWifiNetwork, shouldRunAggressiveCacheOnNetwork, needsUncachedRemoteResolve } from './networkPlayPolicy';
import type { MediaEnvelope } from './sandboxLayer1';

const cases = [
  ['missing browser', undefined, 'unknown'],
  ['unknown transport', { onLine: true }, 'unknown'],
  ['speed only 4G', { onLine: true, connection: { effectiveType: '4g' } }, 'unknown'],
  ['unknown type', { onLine: true, connection: { type: 'unknown' } }, 'unknown'],
  ['Bluetooth', { onLine: true, connection: { type: 'bluetooth' } }, 'unknown'],
  ['offline without connection API', { onLine: false }, 'offline'],
  ['offline despite stale Wifi', { onLine: false, connection: { type: 'wifi' } }, 'offline'],
  ['none', { onLine: true, connection: { type: 'none' } }, 'offline'],
  ['offline despite save-data', { onLine: false, connection: { saveData: true } }, 'offline'],
  ['Wifi', { onLine: true, connection: { type: 'wifi' } }, 'unmetered'],
  ['ethernet', { onLine: true, connection: { type: 'ethernet' } }, 'unmetered'],
  ['cellular', { onLine: true, connection: { type: 'cellular' } }, 'metered'],
  ['WiMAX', { onLine: true, connection: { type: 'wimax' } }, 'metered'],
  ['save-data on Wifi', { onLine: true, connection: { type: 'wifi', saveData: true } }, 'metered'],
  ['save-data unknown', { onLine: true, connection: { saveData: true } }, 'metered'],
  ['legacy Mozilla Wifi', { onLine: true, mozConnection: { type: 'wifi' } }, 'unmetered'],
  ['legacy WebKit cellular', { onLine: true, webkitConnection: { type: 'cellular' } }, 'metered'],
] as const;

describe('network playback policy', () => {
  afterEach(() => vi.unstubAllGlobals());
  for (const [name, navigatorValue, expected] of cases) {
    it(name, () => {
      vi.stubGlobal('navigator', navigatorValue);
      expect(getNetworkPlayPolicy()).toBe(expected);
      expect(isWifiNetwork()).toBe(expected === 'unmetered');
      expect(isCellularNetwork()).toBe(expected === 'metered');
      expect(shouldRunAggressiveCacheOnNetwork()).toBe(expected === 'unmetered');
    });
  }
  it('local playback never becomes a remote resolve because the network is unknown/offline', () => {
    vi.stubGlobal('navigator', { onLine: false });
    for (const provider of ['local-vault', 'stream-cache', 'indexeddb', 'blob']) {
      expect(needsUncachedRemoteResolve({ provider } as MediaEnvelope)).toBe(false);
    }
  });
});
