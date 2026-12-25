// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import MobileCombinedDock from './MobileCombinedDock';

vi.mock('../i18n', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { label: string; count: number }) => {
      if (key === 'shell.mobileNav') return 'Primary mobile navigation';
      if (key === 'shell.navBadge' && values) return `${values.label}, ${values.count} new`;
      return key;
    },
  }),
}));

const Icon = () => React.createElement('svg', { 'aria-hidden': true });
const navItems = [
  { id: 'home', label: 'Home', icon: Icon },
  { id: 'locker', label: 'Music', icon: Icon },
  { id: 'podcasts', label: 'Podcasts', shortLabel: 'Pods', icon: Icon },
  { id: 'audiobooks', label: 'Audiobooks', shortLabel: 'Audiobooks', icon: Icon },
  { id: 'mobile-menu', label: 'Menu', icon: Icon },
];

describe('MobileCombinedDock visible navigation', () => {
  let container: HTMLDivElement;
  let root: Root;
  const actGlobal = globalThis as typeof globalThis & {
    IS_REACT_ACT_ENVIRONMENT?: boolean;
  };
  let previousActFlag: boolean | undefined;

  beforeEach(() => {
    previousActFlag = actGlobal.IS_REACT_ACT_ENVIRONMENT;
    actGlobal.IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    if (previousActFlag === undefined) delete actGlobal.IS_REACT_ACT_ENVIRONMENT;
    else actGlobal.IS_REACT_ACT_ENVIRONMENT = previousActFlag;
  });

  it.each([false, true])('retains all labels and accessible state with mini player=%s', (showMiniPlayer) => {
    act(() => root.render(
      React.createElement(MobileCombinedDock, {
        navItems,
        navActiveId: 'audiobooks',
        navBadges: { locker: 12 },
        showMiniPlayer,
        miniPlayer: React.createElement('span', null, 'Fictional player'),
        onNavigate: vi.fn(),
      }),
    ));

    expect(container.querySelector('nav')?.getAttribute('aria-label'))
      .toBe('Primary mobile navigation');
    expect(
      Array.from(container.querySelectorAll('.mobile-bottom-nav-label'), node => node.textContent),
    ).toEqual(['Home', 'Music', 'Pods', 'Audiobooks', 'Menu']);
    expect(container.querySelector('[data-testid="nav-tab-podcasts"]')?.getAttribute('aria-label'))
      .toBe('Podcasts');
    expect(container.querySelector('[data-testid="nav-tab-locker"]')?.getAttribute('aria-label'))
      .toBe('Music, 12 new');
    expect(container.querySelector('.mobile-bottom-nav-badge')?.textContent).toBe('9+');
    expect(container.querySelector('[data-testid="nav-tab-audiobooks"]')?.getAttribute('aria-current'))
      .toBe('page');
    expect(container.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
    expect(Boolean(container.querySelector('.mobile-combined-dock-player'))).toBe(showMiniPlayer);
  });

  it('dispatches each navigation click once through the existing callback', () => {
    const onNavigate = vi.fn();
    act(() => root.render(
      React.createElement(MobileCombinedDock, {
        navItems,
        navActiveId: 'home',
        showMiniPlayer: false,
        miniPlayer: null,
        onNavigate,
      }),
    ));

    for (const item of navItems) {
      const button = container.querySelector<HTMLButtonElement>(
        `[data-testid="nav-tab-${item.id}"]`,
      );
      expect(button).not.toBeNull();
      act(() => button!.click());
    }
    expect(onNavigate.mock.calls).toEqual(navItems.map(item => [item.id]));
  });
});
