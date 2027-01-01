/** @vitest-environment jsdom */
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import SystemLogin from './SystemLogin';
import en from '../i18n/locales/en.json';

vi.mock('../stations/useSupportingOpenVinylTone', () => ({
  useSupportingOpenVinylTone: () => 'light',
}));
vi.mock('../i18n', async () => {
  const { default: locale } = await import('../i18n/locales/en.json');
  return {
    useTranslation: () => ({
      t: (key: string) => key === 'onboarding.finish.saveFailed'
        ? locale.onboarding.finish.saveFailed : key,
    }),
  };
});

const globals = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
const previousActFlag = globals.IS_REACT_ACT_ENVIRONMENT;
const profile = { id: 'fixture-profile', displayName: 'Fixture User', createdAt: 1, lastActiveAt: 1 };

describe('SystemLogin profile-entry feedback', () => {
  let container: HTMLDivElement;
  let root: ReturnType<typeof createRoot>;
  const onEnter = vi.fn<(name: string) => void>();
  const onSelect = vi.fn<(id: string) => void>();

  beforeAll(() => { globals.IS_REACT_ACT_ENVIRONMENT = true; });
  afterAll(() => { globals.IS_REACT_ACT_ENVIRONMENT = previousActFlag; });
  beforeEach(() => {
    onEnter.mockReset();
    onSelect.mockReset();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(createElement(SystemLogin, { profiles: [profile], onEnter, onSelect })));
  });
  afterEach(() => { act(() => root.unmount()); container.remove(); });

  const alert = () => container.querySelector('[role="alert"]');
  function enterName(value: string) {
    const input = container.querySelector<HTMLInputElement>('input')!;
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!;
    act(() => { setter.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });
  }
  function submit() {
    act(() => {
      container.querySelector<HTMLFormElement>('form')!
        .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });
  }
  function selectProfile() {
    act(() => { container.querySelector<HTMLButtonElement>('.profile-entry-existing-button')!.click(); });
  }

  it('reports a failed creation and permits a successful retry', () => {
    onEnter.mockImplementationOnce(() => { throw new Error('Fixture persistence failure'); });
    enterName('  Example  ');
    submit();
    expect(onEnter).toHaveBeenCalledWith('Example');
    expect(alert()?.textContent).toBe(en.onboarding.finish.saveFailed);
    submit();
    expect(onEnter).toHaveBeenCalledTimes(2);
    expect(alert()).toBeNull();
  });

  it('reports a failed selection and permits a successful retry', () => {
    onSelect.mockImplementationOnce(() => { throw new Error('Fixture persistence failure'); });
    selectProfile();
    expect(onSelect).toHaveBeenCalledWith(profile.id);
    expect(alert()?.textContent).toBe(en.onboarding.finish.saveFailed);
    selectProfile();
    expect(onSelect).toHaveBeenCalledTimes(2);
    expect(alert()).toBeNull();
  });

  it('does not submit an empty name', () => {
    submit();
    expect(onEnter).not.toHaveBeenCalled();
    expect(alert()).toBeNull();
  });
});
