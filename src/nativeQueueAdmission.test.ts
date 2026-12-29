import { describe, expect, it } from 'vitest';
import { NativeQueueAdmission } from './nativeQueueAdmission';

describe('native queue admission', () => {
  it('waits for acknowledgement whether enqueue or play arrives first', async () => {
    const gate = new NativeQueueAdmission(100, 4);
    const before = gate.wait('a');
    const ticket = gate.begin('a');
    const after = gate.wait('a');
    expect(gate.isAdmitted('a', ticket)).toBe(false);
    gate.acknowledged('a', ticket, true);
    expect(await before).toBe(ticket);
    expect(await after).toBe(ticket);
    expect(gate.isAdmitted('a', ticket)).toBe(true);
  });

  it('rejects superseded waiters and ignores an old acknowledgement', async () => {
    const gate = new NativeQueueAdmission(100, 4);
    const old = gate.begin('old');
    const waiter = gate.wait('old');
    const next = gate.begin('next');
    gate.acknowledged('old', old, true);
    expect(await waiter).toBeNull();
    expect(gate.isAdmitted('old', old)).toBe(false);
    gate.acknowledged('next', next, true);
    expect(await gate.wait('next')).toBe(next);
  });

  it('retains same-epoch waiters but rejects an obsolete play ticket', async () => {
    const gate = new NativeQueueAdmission(100, 4);
    const old = gate.begin('same');
    const waiter = gate.wait('same');
    const next = gate.begin('same');
    gate.acknowledged('same', old, true);
    expect(gate.isAdmitted('same', old)).toBe(false);
    gate.acknowledged('same', next, true);
    expect(await waiter).toBe(next);
  });

  it('bounds pending capacity and times out without a matching play', async () => {
    const gate = new NativeQueueAdmission(20, 2);
    const first = gate.wait('wait');
    const second = gate.wait('wait');
    expect(await gate.wait('wait')).toBeNull();
    expect(await first).toBeNull();
    expect(await second).toBeNull();
  });

  it('invalidates pending work on stop and cannot resurrect a retired epoch', async () => {
    const gate = new NativeQueueAdmission(100, 4);
    const ticket = gate.begin('stop');
    const waiter = gate.wait('stop');
    gate.invalidate();
    gate.acknowledged('stop', ticket, true);
    gate.adoptCommitted('stop');
    expect(await waiter).toBeNull();
    expect(await gate.wait('stop')).toBeNull();
  });

  it('adopts an exact committed native queue only after WebView reconstruction', async () => {
    const gate = new NativeQueueAdmission(100, 4);
    const waiter = gate.wait('restored');
    gate.adoptCommitted('restored');
    const ticket = await waiter;
    expect(ticket).not.toBeNull();
    expect(gate.isAdmitted('restored', ticket!)).toBe(true);
  });
});
