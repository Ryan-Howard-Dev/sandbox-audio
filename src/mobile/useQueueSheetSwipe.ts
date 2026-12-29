import { useEffect, useRef, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  beginQueueSwipe,
  cancelQueueSwipe,
  consumeQueueSwipeClick,
  createQueueSwipeState,
  finishQueueSwipe,
  moveQueueSwipe,
  type QueueSwipeDirection,
} from './queueSheetGesture';

/** Bind only to the existing queue affordance or non-scrolling queue bar, never to a sheet/list ancestor. */
export function useQueueSheetSwipe({
  direction,
  enabled,
  onTrigger,
  onTap,
}: {
  direction: QueueSwipeDirection;
  enabled: boolean;
  onTrigger: () => void;
  onTap?: () => void;
}) {
  const gesture = useRef(createQueueSwipeState());
  // Distinct contacts can start on list rows or transport, outside this gesture target.
  // Only a canceled in-flight sequence owns these identities; the observer never handles scrolling.
  const blockedPointers = useRef(new Set<number>());
  useEffect(() => {
    const cancel = () => {
      gesture.current = cancelQueueSwipe(gesture.current);
      blockedPointers.current.clear();
    };
    if (!enabled) {
      cancel();
      return;
    }
    const observeDistinctPointer = (event: PointerEvent) => {
      // Track further contacts across all surfaces until the canceled sequence ends.
      if (blockedPointers.current.size > 0) {
        blockedPointers.current.add(event.pointerId);
        return;
      }
      const active = gesture.current.active;
      if (!active || active.id === event.pointerId) return;
      blockedPointers.current.add(active.id);
      blockedPointers.current.add(event.pointerId);
      gesture.current = cancelQueueSwipe(gesture.current);
      // Passive capture observation: never cancel or stop the other surface's event.
    };
    const releaseBlockedPointer = (event: PointerEvent) => {
      blockedPointers.current.delete(event.pointerId);
    };
    const observePointerCancel = (event: PointerEvent) => {
      releaseBlockedPointer(event);
      gesture.current = cancelQueueSwipe(gesture.current, event.pointerId);
    };
    const onVisibility = () => { if (document.visibilityState === 'hidden') cancel(); };
    window.addEventListener('pointerdown', observeDistinctPointer, { capture: true, passive: true });
    window.addEventListener('pointerup', releaseBlockedPointer, { capture: true, passive: true });
    window.addEventListener('pointercancel', observePointerCancel, { capture: true, passive: true });
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('pointerdown', observeDistinctPointer, true);
      window.removeEventListener('pointerup', releaseBlockedPointer, true);
      window.removeEventListener('pointercancel', observePointerCancel, true);
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', onVisibility);
      cancel();
    };
  }, [enabled, direction]);

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    // Capture runs before this target handler. Never re-admit the secondary contact
    // or another contact on the affordance before the canceled sequence is released.
    if (blockedPointers.current.size > 0) {
      blockedPointers.current.add(event.pointerId);
      return;
    }
    const next = beginQueueSwipe(gesture.current, {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      primary: event.isPrimary, kind: event.pointerType, button: event.button,
    }, direction, enabled);
    gesture.current = next.state;
    if (!next.capture) return;
    event.stopPropagation();
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* implicit touch capture remains */ }
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    if (gesture.current.active?.id !== event.pointerId) return;
    event.stopPropagation();
    gesture.current = moveQueueSwipe(gesture.current, event.pointerId, event.clientX, event.clientY);
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    if (gesture.current.active?.id !== event.pointerId) return;
    event.stopPropagation();
    const next = finishQueueSwipe(gesture.current, event.pointerId, event.clientX, event.clientY, enabled);
    gesture.current = next.state;
    if (next.trigger) onTrigger();
  };

  const cancelPointer = (event: ReactPointerEvent<HTMLElement>) => {
    if (gesture.current.active?.id !== event.pointerId) return;
    event.stopPropagation();
    gesture.current = cancelQueueSwipe(gesture.current, event.pointerId);
  };

  const onClick = (event: MouseEvent<HTMLElement>) => {
    const pointerType = (event.nativeEvent as MouseEvent<HTMLElement>['nativeEvent'] & { pointerType?: string }).pointerType;
    const next = consumeQueueSwipeClick(gesture.current, event.detail === 0 && !pointerType);
    gesture.current = next.state;
    if (next.suppress) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    onTap?.();
  };

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: cancelPointer,
    onLostPointerCapture: cancelPointer,
    onClick,
  };
}
