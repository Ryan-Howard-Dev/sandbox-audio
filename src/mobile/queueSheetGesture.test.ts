import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import {
  beginQueueSwipe, cancelQueueSwipe, consumeQueueSwipeClick, createQueueSwipeState,
  finishQueueSwipe, moveQueueSwipe, QUEUE_SWIPE_MIN_PX,
  type QueuePointerSample, type QueueSwipeDirection, type QueueSwipeState,
} from './queueSheetGesture';

const pointer = (patch: Partial<QueuePointerSample> = {}): QueuePointerSample =>
  ({ id: 1, x: 100, y: 200, primary: true, kind: 'touch', button: 0, ...patch });
const start = (direction: QueueSwipeDirection = 'up', sample = pointer()) =>
  beginQueueSwipe(createQueueSwipeState(), sample, direction, true).state;
const finish = (state: QueueSwipeState, dx: number, dy: number, enabled = true) =>
  finishQueueSwipe(state, 1, 100 + dx, 200 + dy, enabled);

describe('dedicated queue sheet swipe', () => {
  it('small tap still activates once', () => {
    const f = finish(start(), 2, -3);
    assert.equal(f.trigger, false);
    assert.equal(consumeQueueSwipeClick(f.state, false).suppress, false);
  });
  for (const direction of ['up', 'down'] as const) {
    const sign = direction === 'up' ? -1 : 1;
    for (const [name,dx,dy,want] of [
      ['exact threshold', 0, QUEUE_SWIPE_MIN_PX, true],
      ['above threshold', 3, 95, true],
      ['below threshold', 0, QUEUE_SWIPE_MIN_PX - 1, false],
      ['wrong direction', 0, -90, false],
      ['horizontal', 90, 12, false],
      ['diagonal below ratio', 40, 56, false],
      ['diagonal meeting ratio', 30, 60, true],
    ] as const) {
      it(`${direction}: ${name}`, () => {
        const f = finish(start(direction), dx, dy * sign);
        assert.equal(f.trigger, want);
        assert.equal(consumeQueueSwipeClick(f.state, false).suppress, true);
      });
    }
  }
  it('horizontal first cannot later become a vertical action', () => {
    const state = moveQueueSwipe(start(), 1, 125, 199);
    assert.equal(finish(state, 0, -90).trigger, false);
  });
  it('wrong direction first cannot later become a vertical action', () => {
    const state = moveQueueSwipe(start(), 1, 100, 220);
    assert.equal(finish(state, 0, -90).trigger, false);
  });
  it('return below threshold after crossing cancels action', () => {
    const state = moveQueueSwipe(start(), 1, 100, 110);
    const f = finish(state, 0, -6);
    assert.equal(f.trigger, false);
    assert.equal(consumeQueueSwipeClick(f.state, false).suppress, true);
  });
  it('trigger only on release and at most once', () => {
    const state = moveQueueSwipe(start(), 1, 100, 110);
    assert.notEqual(state.active, null);
    const f = finish(state, 0, -90);
    assert.equal(f.trigger, true);
    assert.equal(finish(f.state, 0, -90).trigger, false);
  });
  for (const name of ['pointer-cancel', 'lost-capture', 'visibility/blur'] as const) {
    it(`${name} cannot dismiss/open even after threshold`, () => {
      const state = moveQueueSwipe(start(), 1, 100, 100);
      const canceled = cancelQueueSwipe(state, name === 'visibility/blur' ? undefined : 1);
      assert.equal(finish(canceled, 0, -100).trigger, false);
      assert.equal(consumeQueueSwipeClick(canceled, false).suppress, true);
    });
  }
  it('unrelated pointer move/up/cancel cannot take control', () => {
    const s = start();
    assert.equal(moveQueueSwipe(s, 2, 0, 0), s);
    assert.equal(finishQueueSwipe(s, 2, 0, 0, true).trigger, false);
    assert.equal(cancelQueueSwipe(s, 2), s);
    assert.equal(finish(s, 0, -90).trigger, true);
  });
  it('second contact invalidates the active swipe', () => {
    const s = beginQueueSwipe(start(), pointer({ id: 2, primary: false }), 'up', true);
    assert.equal(s.capture, false);
    assert.equal(finish(s.state, 0, -90).trigger, false);
    assert.equal(consumeQueueSwipeClick(s.state, false).suppress, true);
  });
  it('two late pointer clicks after multi-contact cancellation cannot act', () => {
    const state = beginQueueSwipe(start(), pointer({ id: 2, primary: false }), 'up', true).state;
    const first = consumeQueueSwipeClick(state, false);
    assert.equal(first.suppress, true);
    assert.equal(consumeQueueSwipeClick(first.state, false).suppress, true);
  });
  it('disabled start leaves fallback tap available', () => {
    const s = beginQueueSwipe(createQueueSwipeState(), pointer(), 'up', false);
    assert.equal(s.capture, false);
    assert.equal(consumeQueueSwipeClick(s.state, false).suppress, false);
    assert.equal(finish(s.state, 0, -90).trigger, false);
  });
  it('queue becomes unavailable between start and release', () => {
    const f = finish(start(), 0, -90, false);
    assert.equal(f.trigger, false);
    assert.equal(consumeQueueSwipeClick(f.state, false).suppress, true);
  });
  it('mouse retains normal click, never directional swipe', () => {
    const s = beginQueueSwipe(createQueueSwipeState(), pointer({ kind: 'mouse' }), 'up', true);
    assert.equal(s.capture, false);
    assert.equal(finish(s.state, 0, -90).trigger, false);
    assert.equal(consumeQueueSwipeClick(s.state, false).suppress, false);
  });
  it('primary pen supports the same deliberate directional gesture', () => {
    assert.equal(finish(start('down', pointer({ kind: 'pen' })), 0, 90).trigger, true);
  });
  it('right-button and standalone non-primary contact rejected', () => {
    for (const sample of [pointer({ button: 2 }), pointer({ primary: false })]) {
      assert.equal(beginQueueSwipe(createQueueSwipeState(), sample, 'up', true).capture, false);
    }
  });
  it('all stray pointer clicks are suppressed after a valid swipe', () => {
    const f = finish(start(), 0, -90);
    const first = consumeQueueSwipeClick(f.state, false);
    assert.equal(first.suppress, true);
    assert.equal(consumeQueueSwipeClick(first.state, false).suppress, true);
  });
  it('keyboard or assistive click is never suppressed', () => {
    const f = finish(start(), 0, -90);
    const assistive = consumeQueueSwipeClick(f.state, true);
    assert.equal(assistive.suppress, false);
    assert.equal(consumeQueueSwipeClick(assistive.state, false).suppress, true);
  });
  it('next physical tap clears stale suppression', () => {
    const f = finish(start(), 0, -90);
    const next = beginQueueSwipe(f.state, pointer(), 'up', true);
    assert.equal(next.capture, true);
    assert.equal(consumeQueueSwipeClick(finish(next.state, 0, 0).state, false).suppress, false);
  });
  it('cancel before motion still cannot cause a click', () => {
    assert.equal(consumeQueueSwipeClick(cancelQueueSwipe(start()), false).suppress, true);
  });
});
