import { describe, expect, it } from 'vitest';
import { handlePromptDialogKeyDown } from './promptDialogKeyboard';

type Scenario = [string, string, number, boolean, string, [number, number, boolean, boolean]];

const cases: Scenario[] = [
  ['IME Enter', 'Enter', 13, true, 'text', [0, 0, false, true]],
  ['IME Escape', 'Escape', 27, true, 'text', [0, 0, false, true]],
  ['legacy IME keyCode 229', 'Enter', 229, false, 'text', [0, 0, false, true]],
  ['plain Enter', 'Enter', 13, false, ' some text ', [1, 1, true, true]],
  ['plain Escape', 'Escape', 27, false, 'text', [0, 1, true, true]],
  ['typing a letter', 'a', 65, false, 'text', [0, 0, false, false]],
  ['IME mobile Back', 'Back', 4, true, 'text', [0, 0, false, true]],
  ['plain mobile Back reaches overlay', 'Back', 4, false, 'text', [0, 1, false, false]],
  ['blank Enter does not submit', 'Enter', 13, false, '   ', [0, 0, true, true]],
];

describe('prompt dialog keyboard interaction', () => {
  it.each(cases)('%s', (_label, key, keyCode, isComposing, value, expected) => {
    let submissions = 0;
    let closes = 0;
    let prevented = false;
    let stopped = false;
    const event = {
      key,
      keyCode,
      nativeEvent: { isComposing },
      preventDefault: () => { prevented = true; },
      stopPropagation: () => { stopped = true; },
    };
    const close = () => { closes += 1; };
    // Model PromptDialog's existing submit callback and its parent overlay.
    const submit = () => {
      if (!value.trim()) return;
      submissions += 1;
      close();
    };

    handlePromptDialogKeyDown(event, submit, close);
    if (!stopped && (key === 'Escape' || key === 'Back' || keyCode === 4)) close();

    expect([submissions, closes, prevented, stopped]).toEqual(expected);
  });
});
