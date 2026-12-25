/**
 * @vitest-environment node
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { shouldShowOnboardingWizard } from './sandboxSettings';

const { runtime, unexpected } = vi.hoisted(() => ({
  runtime: { native: false, os: 'web' },
  unexpected: () => { throw new Error('Unrelated runtime dependency invoked'); },
}));
vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => runtime.native,
    getPlatform: () => runtime.os,
  },
}));
vi.mock('./castPlatform', () => ({ getCastRuntime: unexpected }));
vi.mock('./networkPlayPolicy', () => ({ isWifiNetwork: unexpected }));
vi.mock('./androidNativePlaybackSettings', () => ({ loadAndroidNativePlaybackEnabled: unexpected }));
vi.mock('./sonicPeqPresets', () => ({ normalizeSonicPeqPresetId: unexpected }));

type Fixture = {
  native?: boolean;
  os?: string;
  tauri?: boolean;
  leanback?: boolean;
  tablet?: boolean;
  w: number;
  h: number;
  ua: string;
  complete?: boolean;
};
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
const originalNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

function configure(fixture: Fixture) {
  runtime.native = fixture.native ?? false;
  runtime.os = fixture.os ?? 'web';
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true, writable: true, value: { userAgent: fixture.ua },
  });
  Object.defineProperty(globalThis, 'window', { configurable: true, writable: true, value: {
    innerWidth: fixture.w,
    innerHeight: fixture.h,
    screen: { width: fixture.w, height: fixture.h },
    location: { search: '' },
    matchMedia: (query: string) => ({
      matches: query.startsWith('(max-width:') && fixture.w <= 767,
    }),
    SandboxNative: {
      isLeanbackTv: () => fixture.leanback ?? false,
      isTabletFormFactor: () => fixture.tablet ?? false,
    },
    ...(fixture.tauri ? { __TAURI_INTERNALS__: {} } : {}),
  } });
  if (fixture.complete) localStorage.setItem('sandbox_onboarding_complete', 'true');
}

describe('first-run onboarding shell selection', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  afterEach(() => {
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (originalNavigator) Object.defineProperty(globalThis, 'navigator', originalNavigator);
    else Reflect.deleteProperty(globalThis, 'navigator');
  });

  const cases: Array<[string, Fixture, boolean]> = [
    ['native Leanback bridge', { native: true, os: 'android', leanback: true, w: 1920, h: 1080, ua: 'Android Mobile' }, false],
    ['native Android TV user agent', { native: true, os: 'android', w: 1920, h: 1080, ua: 'Android SHIELD' }, false],
    ['native Android phone', { native: true, os: 'android', w: 412, h: 915, ua: 'Android Mobile' }, true],
    ['native landscape tablet', { native: true, os: 'android', tablet: true, w: 1024, h: 600, ua: 'Android' }, true],
    ['native iOS', { native: true, os: 'ios', w: 390, h: 844, ua: 'iPhone' }, true],
    ['Tauri desktop', { tauri: true, w: 1200, h: 800, ua: 'Windows' }, true],
    ['narrow web PWA', { w: 390, h: 844, ua: 'Browser' }, true],
    ['wide web PWA', { w: 1200, h: 800, ua: 'Browser' }, false],
    ['completed Tauri onboarding', { tauri: true, w: 1200, h: 800, ua: 'Windows', complete: true }, false],
  ];
  it.each(cases)('%s', (_label, fixture, expected) => {
    configure(fixture);
    expect(shouldShowOnboardingWizard()).toBe(expected);
  });
});
