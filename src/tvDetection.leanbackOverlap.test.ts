/**
 * @vitest-environment node
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
  },
}));

vi.mock('./platformEnv', () => ({
  isCapacitorNative: () => true,
  isTauri: () => false,
}));

import { detectTVPlatform, isAndroidTabletNative } from './tvDetection';
import { isNativeCapacitorNonTv } from './hooks/mobileShellLayout';

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

function setNativeBridge(leanback: boolean, tablet: boolean) {
  Object.defineProperty(globalThis, 'window', { configurable: true, writable: true, value: {
    SandboxNative: {
      isLeanbackTv: () => leanback,
      isTabletFormFactor: () => tablet,
    },
    location: { search: '' },
  } });
}

describe('native Android Leanback and tablet overlap', () => {
  afterEach(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });

  it('gives the explicit Leanback feature precedence over sw600dp', () => {
    setNativeBridge(true, true);
    expect(isAndroidTabletNative()).toBe(false);
    expect(detectTVPlatform()).toBe(true);
    expect(isNativeCapacitorNonTv()).toBe(false);
  });

  it('preserves a genuine sw600dp tablet without Leanback', () => {
    setNativeBridge(false, true);
    expect(isAndroidTabletNative()).toBe(true);
    expect(detectTVPlatform()).toBe(false);
    expect(isNativeCapacitorNonTv()).toBe(true);
  });
});
