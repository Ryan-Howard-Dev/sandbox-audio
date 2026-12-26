/**
 * @vitest-environment node
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyPlatformTypography, initPlatformTypography, PLATFORM_FONTS } from './platformTypography';

const { platform } = vi.hoisted(() => ({ platform: { windows: false } }));
vi.mock('./platformEnv', () => ({
  isTauri: () => platform.windows,
  detectDesktopOs: () => platform.windows ? 'windows' : null,
}));

const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
const css = new Map<string, string>();
const style = {
  setProperty: (key: string, value: string) => { css.set(key, value); },
  fontSize: '',
};
const dispatch = vi.fn((_event: Event) => true);

function expectApplied(fontId: keyof typeof PLATFORM_FONTS, size: number) {
  expect(css.get('--font-ui')).toBe(PLATFORM_FONTS[fontId].stack);
  expect(style.fontSize).toBe(size + 'px');
  expect(dispatch).toHaveBeenCalledTimes(1);
  expect(dispatch.mock.calls[0]?.[0]).toMatchObject({ type: 'sandbox-typography-change' });
}

describe('typography works with unavailable browser storage', () => {
  beforeEach(() => {
    localStorage.clear();
    css.clear();
    style.fontSize = '';
    dispatch.mockClear();
    platform.windows = false;
    Object.defineProperty(globalThis, 'document', {
      configurable: true, writable: true, value: { documentElement: { style } },
    });
    Object.defineProperty(globalThis, 'window', {
      configurable: true, writable: true, value: { dispatchEvent: dispatch },
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });

  function blockStorage() {
    vi.spyOn(localStorage, 'getItem').mockImplementation(() => {
      throw new DOMException('Storage blocked', 'SecurityError');
    });
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage blocked', 'SecurityError');
    });
  }

  it('uses the web default and emits an update when storage is blocked', () => {
    blockStorage();
    expect(initPlatformTypography()).toEqual({ fontId: 'inter', sizePx: 14 });
    expectApplied('inter', 14);
  });

  it('preserves the Windows desktop default when storage is blocked', () => {
    platform.windows = true;
    blockStorage();
    expect(initPlatformTypography()).toEqual({ fontId: 'inter', sizePx: 16 });
    expectApplied('inter', 16);
  });

  it('applies current-session typography and notifies listeners when quota is exhausted', () => {
    vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('Storage full', 'QuotaExceededError');
    });
    applyPlatformTypography('jetbrains', 23);
    expectApplied('jetbrains', 23);
    expect(localStorage.getItem('sandbox_ui_font_id')).toBeNull();
  });

  it('continues after a quota failure on a later write', () => {
    const originalSet = localStorage.setItem.bind(localStorage);
    vi.spyOn(localStorage, 'setItem').mockImplementation((key, value) => {
      if (key === 'sandbox_ui_font_size') throw new DOMException('Storage full', 'QuotaExceededError');
      originalSet(key, value);
    });
    applyPlatformTypography('jetbrains', 23);
    expectApplied('jetbrains', 23);
    expect(localStorage.getItem('sandbox_ui_font_id')).toBe('jetbrains');
    expect(localStorage.getItem('sandbox_ui_font_size')).toBeNull();
  });

  it('retains the legacy font and size migration', () => {
    localStorage.setItem('sandbox_font', 'JetBrains Mono');
    localStorage.setItem('sandbox_ui_font_size', '18');
    expect(initPlatformTypography()).toEqual({ fontId: 'jetbrains', sizePx: 18 });
    expectApplied('jetbrains', 18);
    expect(localStorage.getItem('sandbox_ui_font_id')).toBe('jetbrains');
  });

  it('preserves the explicit modern font over its legacy representation', () => {
    localStorage.setItem('sandbox_ui_font_id', 'barlow');
    localStorage.setItem('sandbox_ui_font_size', '22');
    localStorage.setItem('sandbox_font', 'IBM Plex Mono');
    expect(initPlatformTypography()).toEqual({ fontId: 'barlow', sizePx: 22 });
    expectApplied('barlow', 22);
  });

  it('continues clamping and storing ordinary settings', () => {
    applyPlatformTypography('inter', 99);
    expectApplied('inter', 24);
    expect(localStorage.getItem('sandbox_ui_font_size')).toBe('24');
    expect(localStorage.getItem('sandbox_font')).toBe('sans-serif');
  });
});
