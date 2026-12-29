/** Deliberate directional swipe from a dedicated queue affordance, never from list rows. */
export type QueueSwipeDirection = 'up' | 'down';

export interface QueuePointerSample {
  id: number;
  x: number;
  y: number;
  primary: boolean;
  kind: string;
  button: number;
}

type ActiveGesture = {
  id: number;
  x: number;
  y: number;
  direction: QueueSwipeDirection;
  axis: 'pending' | 'vertical' | 'blocked';
  moved: boolean;
};

export interface QueueSwipeState {
  active: ActiveGesture | null;
  suppressClick: boolean;
}

export const QUEUE_SWIPE_MIN_PX = 56;
const SLOP_PX = 10;
const AXIS_RATIO = 1.5;

export function createQueueSwipeState(): QueueSwipeState {
  return { active: null, suppressClick: false };
}

export function cancelQueueSwipe(state: QueueSwipeState, id?: number): QueueSwipeState {
  if (!state.active || (id !== undefined && state.active.id !== id)) return state;
  return { active: null, suppressClick: true };
}

export function beginQueueSwipe(
  state: QueueSwipeState,
  sample: QueuePointerSample,
  direction: QueueSwipeDirection,
  enabled: boolean,
): { state: QueueSwipeState; capture: boolean } {
  // A second contact invalidates an in-flight gesture, rather than taking ownership.
  if (state.active) return { state: cancelQueueSwipe(state), capture: false };
  if (!sample.primary) return { state, capture: false };
  if (!enabled || !['touch', 'pen'].includes(sample.kind) || sample.button !== 0) {
    return { state: createQueueSwipeState(), capture: false };
  }
  return {
    state: {
      active: { id: sample.id, x: sample.x, y: sample.y, direction, axis: 'pending', moved: false },
      suppressClick: false,
    },
    capture: true,
  };
}

export function moveQueueSwipe(state: QueueSwipeState, id: number, x: number, y: number): QueueSwipeState {
  const active = state.active;
  if (!active || active.id !== id) return state;
  const dx = Math.abs(x - active.x);
  const dy = y - active.y;
  const signed = active.direction === 'down' ? dy : -dy;
  const moved = active.moved || Math.max(dx, Math.abs(dy)) >= SLOP_PX;
  let axis = active.axis;
  if (axis !== 'blocked' && moved) {
    // Lock out horizontal or reversed motion. A later diagonal turn must not open the sheet.
    if (signed <= -SLOP_PX || (dx >= SLOP_PX && dx >= Math.abs(dy))) {
      axis = 'blocked';
    } else if (signed >= SLOP_PX && signed >= dx * AXIS_RATIO) {
      axis = 'vertical';
    }
  }
  return { ...state, active: { ...active, axis, moved } };
}

export function finishQueueSwipe(
  state: QueueSwipeState,
  id: number,
  x: number,
  y: number,
  enabled: boolean,
): { state: QueueSwipeState; trigger: boolean } {
  if (!state.active || state.active.id !== id) return { state, trigger: false };
  if (!enabled) return { state: cancelQueueSwipe(state, id), trigger: false };
  const next = moveQueueSwipe(state, id, x, y);
  const active = next.active!;
  const signed = (y - active.y) * (active.direction === 'down' ? 1 : -1);
  const dx = Math.abs(x - active.x);
  const trigger = active.axis === 'vertical' && signed >= QUEUE_SWIPE_MIN_PX && signed >= dx * AXIS_RATIO;
  return { state: { active: null, suppressClick: active.moved || trigger }, trigger };
}

export function consumeQueueSwipeClick(
  state: QueueSwipeState,
  keyboardOrAssistive: boolean,
): { state: QueueSwipeState; suppress: boolean } {
  // Keyboard / assistive activation remains available even after a canceled pointer sequence.
  return {
    // A canceled or completed swipe may emit more than one late pointer click.
    // A fresh primary pointer-down, not the first click, releases this guard.
    state,
    suppress: state.suppressClick && !keyboardOrAssistive,
  };
}
