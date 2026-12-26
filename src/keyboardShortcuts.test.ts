// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerKeyboardShortcuts } from './keyboardShortcuts';

vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'web' } }));
vi.mock('./sandboxSettings', () => ({ getPlaybackVolumeCap: () => 1 }));

describe('global playback shortcuts preserve focused controls', () => {
  const togglePlay = vi.fn();
  const focusSearch = vi.fn();
  let cleanup: () => void;

  function press(target: HTMLElement, code = 'Space', key = ' ', modifiers: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, code, key, ...modifiers });
    target.dispatchEvent(event);
    return event;
  }

  beforeEach(() => {
    togglePlay.mockClear();
    focusSearch.mockClear();
    cleanup = registerKeyboardShortcuts({
      togglePlay,
      toggleMute: vi.fn(),
      skipBack: vi.fn(),
      skipForward: vi.fn(),
      seekRelative: vi.fn(),
      getVolume: () => 0.5,
      setVolume: vi.fn(),
      focusSearch,
      isIdle: () => false,
    });
  });

  afterEach(() => {
    cleanup();
    document.body.replaceChildren();
  });

  it('leaves a focused queue button Space event available for native activation', () => {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', 'Queue');
    document.body.append(button);
    button.focus();
    expect(document.activeElement).toBe(button);

    expect(press(button).defaultPrevented).toBe(false);
    expect(togglePlay).not.toHaveBeenCalled();
  });

  it('does not also toggle playback after a local role-button handles Space', () => {
    const custom = document.createElement('div');
    custom.tabIndex = 0;
    custom.setAttribute('role', 'button');
    const activate = vi.fn();
    custom.addEventListener('keydown', (event) => {
      if (event.key === ' ') {
        event.preventDefault();
        activate();
      }
    });
    document.body.append(custom);
    custom.focus();

    expect(press(custom).defaultPrevented).toBe(true);
    expect(activate).toHaveBeenCalledOnce();
    expect(togglePlay).not.toHaveBeenCalled();
  });

  it('honours an already-handled Space event from a nested widget', () => {
    const widget = document.createElement('div');
    widget.tabIndex = 0;
    widget.addEventListener('keydown', (event) => event.preventDefault());
    document.body.append(widget);
    widget.focus();

    expect(press(widget).defaultPrevented).toBe(true);
    expect(togglePlay).not.toHaveBeenCalled();
  });

  it('does not consume Space on a focused summary', () => {
    const details = document.createElement('details');
    const summary = document.createElement('summary');
    details.append(summary);
    document.body.append(details);
    summary.focus();

    expect(press(summary).defaultPrevented).toBe(false);
    expect(togglePlay).not.toHaveBeenCalled();
  });

  it('still toggles playback from the shell and from K', () => {
    expect(press(document.body).defaultPrevented).toBe(true);
    expect(press(document.body, 'KeyK', 'k').defaultPrevented).toBe(true);
    expect(togglePlay).toHaveBeenCalledTimes(2);
  });

  it('keeps Ctrl+K, Meta+K and slash inside an open modal instead of focusing background search', () => {
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    const input = document.createElement('input');
    const button = document.createElement('button');
    dialog.append(input, button);
    document.body.append(dialog);
    input.focus();
    expect(press(input, 'KeyK', 'k', { ctrlKey: true }).defaultPrevented).toBe(false);
    expect(press(input, 'KeyK', 'k', { metaKey: true }).defaultPrevented).toBe(false);
    button.focus();
    expect(press(button, 'Slash', '/').defaultPrevented).toBe(false);
    expect(focusSearch).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(button);
  });

  it('still lets Ctrl+K focus search from an input and slash from the shell when no modal is open', () => {
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    expect(press(input, 'KeyK', 'k', { ctrlKey: true }).defaultPrevented).toBe(true);
    expect(press(input, 'Slash', '/').defaultPrevented).toBe(false);
    input.blur();
    expect(press(document.body, 'Slash', '/').defaultPrevented).toBe(true);
    expect(focusSearch).toHaveBeenCalledTimes(2);
  });
});
