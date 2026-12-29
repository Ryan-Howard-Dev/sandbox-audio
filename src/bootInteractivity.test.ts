import assert from 'node:assert/strict';
import { afterEach, describe, it, vi } from 'vitest';

type InputEventName = 'pointerdown' | 'touchstart' | 'keydown';
type Callback = () => void;

/** Isolated window fixture: observes registered resources without real timers. */
class BootWindow {
  readonly listeners = new Map<InputEventName, Callback>();
  readonly timers = new Map<number, Callback>();
  readonly removeAttempts: InputEventName[] = [];
  readonly clearAttempts: number[] = [];
  private nextTimerId = 1;

  constructor(
    private readonly removeFaults: readonly InputEventName[] = [],
    private readonly clearFault = false,
  ) {}

  addEventListener(name: InputEventName, callback: Callback, options: AddEventListenerOptions) {
    assert.deepEqual(options, { capture: true, passive: true });
    assert.equal(this.listeners.has(name), false);
    this.listeners.set(name, callback);
  }

  removeEventListener(name: InputEventName, callback: Callback, capture: boolean) {
    this.removeAttempts.push(name);
    assert.equal(capture, true);
    if (this.removeFaults.includes(name)) throw new Error('fixture remove fault');
    assert.equal(this.listeners.get(name), callback);
    this.listeners.delete(name);
  }

  setTimeout(callback: Callback, delay: number) {
    assert.equal(delay, 30_000);
    const id = this.nextTimerId++;
    this.timers.set(id, callback);
    return id;
  }

  clearTimeout(id: number) {
    this.clearAttempts.push(id);
    if (this.clearFault) throw new Error('fixture clear fault');
    this.timers.delete(id);
  }

  fireInput(name: InputEventName) {
    this.listeners.get(name)?.();
  }

  fireIdle() {
    assert.equal(this.timers.size, 1);
    const timer = this.timers.entries().next().value!;
    this.timers.delete(timer[0]);
    timer[1]();
  }

  assertInstalled() {
    assert.equal(this.listeners.size, 3);
    assert.equal(this.timers.size, 1);
  }

  assertDisposed() {
    assert.equal(this.listeners.size, 0);
    assert.equal(this.timers.size, 0);
  }
}

async function freshGate(window: BootWindow | undefined) {
  vi.resetModules();
  vi.stubGlobal('window', window);
  return import('./bootInteractivity');
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('boot interactivity resource lifecycle', () => {
  const inputs: InputEventName[] = ['pointerdown', 'touchstart', 'keydown'];

  for (const input of inputs) {
    it(`releases on ${input}, drains waiters and removes all resources`, async () => {
      const window = new BootWindow();
      const gate = await freshGate(window);
      gate.initBootInteractivityGate();
      gate.initBootInteractivityGate();
      window.assertInstalled();
      assert.equal(gate.isBootUiInteractive(), false);
      const completed: string[] = [];
      void gate.whenBootUiInteractive().then(() => completed.push('first'));
      gate.runAfterBootInteractive(() => { completed.push('second'); });
      window.fireInput(input);
      await Promise.resolve();
      assert.deepEqual(completed, ['first', 'second']);
      assert.equal(gate.isBootUiInteractive(), true);
      window.assertDisposed();
      gate.initBootInteractivityGate();
      window.assertDisposed();
    });
  }

  it('idle timeout releases and disposes listeners even without any input', async () => {
    const window = new BootWindow();
    const gate = await freshGate(window);
    gate.initBootInteractivityGate();
    const pending = gate.whenBootUiInteractive();
    window.fireIdle();
    await pending;
    window.assertDisposed();
  });

  for (const release of ['markBootInteractiveFromAutomation', 'releaseBootGateForE2e'] as const) {
    it(`${release} before initialisation skips unnecessary resources`, async () => {
      const window = new BootWindow();
      const gate = await freshGate(window);
      gate[release]();
      gate.initBootInteractivityGate();
      assert.equal(gate.isBootUiInteractive(), true);
      window.assertDisposed();
    });

    it(`${release} after initialisation disposes resources and releases once`, async () => {
      const window = new BootWindow();
      const gate = await freshGate(window);
      gate.initBootInteractivityGate();
      const completed: string[] = [];
      gate.runAfterBootInteractive(() => { completed.push('released'); });
      gate[release]();
      gate[release]();
      await Promise.resolve();
      assert.deepEqual(completed, ['released']);
      window.assertDisposed();
    });
  }

  it('SSR guard permits a later real window to initialise', async () => {
    const gate = await freshGate(undefined);
    gate.initBootInteractivityGate();
    assert.equal(gate.isBootUiInteractive(), false);
    const window = new BootWindow();
    vi.stubGlobal('window', window);
    gate.initBootInteractivityGate();
    window.assertInstalled();
    gate.markBootInteractiveFromAutomation();
    window.assertDisposed();
  });

  const faultCases = [
    { name: 'automation with first remove fault', remove: ['pointerdown'] as const, clear: false, idle: false, remainingListeners: 1, remainingTimers: 0 },
    { name: 'automation with clear fault', remove: [] as const, clear: true, idle: false, remainingListeners: 0, remainingTimers: 1 },
    { name: 'idle with every remove and clear fault', remove: ['pointerdown', 'touchstart', 'keydown'] as const, clear: true, idle: true, remainingListeners: 3, remainingTimers: 0 },
  ];

  for (const fixture of faultCases) {
    it(`${fixture.name}: attempts every cleanup and drains FIFO exactly once`, async () => {
      const window = new BootWindow(fixture.remove, fixture.clear);
      const gate = await freshGate(window);
      gate.initBootInteractivityGate();
      const staleCallbacks = [...window.listeners.values(), ...window.timers.values()];
      const completed: string[] = [];
      void gate.whenBootUiInteractive().then(() => completed.push('first'));
      gate.runAfterBootInteractive(() => { completed.push('second'); });
      void gate.whenBootUiInteractive().then(() => completed.push('third'));
      // Check liveness without awaiting a broken gate indefinitely.
      let thrown: unknown;
      try {
        if (fixture.idle) window.fireIdle();
        else gate.markBootInteractiveFromAutomation();
      } catch (error) {
        thrown = error;
      }
      await Promise.resolve();
      assert.deepEqual(completed, ['first', 'second', 'third']);
      assert.equal(thrown, undefined);
      assert.equal(gate.isBootUiInteractive(), true);
      assert.deepEqual(window.removeAttempts, inputs);
      assert.equal(window.clearAttempts.length, 1);
      assert.equal(window.listeners.size, fixture.remainingListeners);
      assert.equal(window.timers.size, fixture.remainingTimers);
      for (const stale of staleCallbacks) stale();
      gate.releaseBootGateForE2e();
      gate.initBootInteractivityGate();
      await Promise.resolve();
      assert.deepEqual(completed, ['first', 'second', 'third']);
      assert.equal(window.removeAttempts.length, 3);
      assert.equal(window.clearAttempts.length, 1);
      gate.runAfterBootInteractive(() => { completed.push('after'); });
      await Promise.resolve();
      assert.deepEqual(completed, ['first', 'second', 'third', 'after']);
    });
  }
});
