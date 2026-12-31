import { useCallback, useEffect, useRef, type TouchEvent as ReactTouchEvent, type PointerEvent as ReactPointerEvent } from 'react';
import {
  shouldExpandFromUpwardPan,
  SHEET_EXPAND_UP_PX,
  SHEET_EXPAND_VELOCITY_PX_MS,
  verticalPanVelocity,
} from './verticalPanGesture';

export interface UseVerticalPanExpandOptions {
  enabled: boolean;
  onExpand: () => void;
  expandThresholdPx?: number;
  expandVelocityPxPerMs?: number;
}

// Bound the one compatibility click after a revoked/completed gesture.
// This is a guard window, not a measured native-device timing contract.
const SWIPE_CLICK_GUARD_MS = 750;

/** Swipe up on the bottom mini player to open full now playing (Tidal-style). */
export function useVerticalPanExpand({
  enabled,
  onExpand,
  expandThresholdPx = SHEET_EXPAND_UP_PX,
  expandVelocityPxPerMs = SHEET_EXPAND_VELOCITY_PX_MS,
}: UseVerticalPanExpandOptions) {
  const active = useRef<{ id: number; x: number; y: number; startT: number; moved: boolean } | null>(null);
  const suppressClickUntil = useRef(0);

  const suppressCompatibilityClick = useCallback(() => {
    suppressClickUntil.current = Date.now() + SWIPE_CLICK_GUARD_MS;
  }, []);

  const cancel = useCallback(() => {
    if (active.current) suppressCompatibilityClick();
    active.current = null;
  }, [suppressCompatibilityClick]);

  useEffect(() => {
    if (!enabled) { cancel(); return; }
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') cancel();
    };
    // TouchEvent.touches is document-wide. A second contact can begin and
    // end outside the mini before the original contact's next move.
    const onDocumentTouchStart = (event: TouchEvent) => {
      const start = active.current;
      if (start && (event.touches.length !== 1 || event.touches[0]?.identifier !== start.id ||
          event.changedTouches?.length !== 1 || event.changedTouches[0]?.identifier !== start.id)) cancel();
    };
    const onDocumentTouchEnd = (event: TouchEvent) => {
      const start = active.current;
      if (!start) return;
      if (event.touches.length !== 0 || event.changedTouches.length !== 1 ||
          event.changedTouches[0]?.identifier !== start.id) {
        cancel();
        return;
      }
      // A valid end normally reaches the owning React surface. If it does
      // not (outside end or stopped propagation), revoke only that same start.
      queueMicrotask(() => { if (active.current === start) cancel(); });
    };
    const onDocumentTouchCancel = () => { if (active.current) cancel(); };
    const passiveCapture = { capture: true, passive: true };
    window.addEventListener('blur', cancel);
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('touchstart', onDocumentTouchStart, passiveCapture);
    document.addEventListener('touchend', onDocumentTouchEnd, passiveCapture);
    document.addEventListener('touchcancel', onDocumentTouchCancel, passiveCapture);
    return () => {
      window.removeEventListener('blur', cancel);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('touchstart', onDocumentTouchStart, true);
      document.removeEventListener('touchend', onDocumentTouchEnd, true);
      document.removeEventListener('touchcancel', onDocumentTouchCancel, true);
      cancel();
    };
  }, [enabled, cancel]);

  const onTouchStart = useCallback(
    (e: ReactTouchEvent) => {
      if (!enabled) return;
      // touches includes contacts outside this surface. A secondary contact
      // cancels ownership instead of taking over the original start position.
      if (active.current || e.touches.length !== 1) {
        cancel();
        suppressCompatibilityClick();
        return;
      }
      suppressClickUntil.current = 0;
      const target = e.target instanceof Element ? e.target : e.target instanceof Node ? e.target.parentElement : null;
      // The metadata/handle owns expansion; native transport controls retain
      // their own touch/tap behaviour without starting an expand gesture.
      if (target?.closest('button,input,select,textarea,a,[role="slider"],[role="switch"],[contenteditable]:not([contenteditable="false"])')) return;
      const t = e.touches[0];
      // Acquire only a newly started, matching, single contact. A malformed
      // start must not grant later movement or its compatibility click.
      if (!t || !Number.isInteger(t.identifier) || e.changedTouches?.length !== 1 ||
          e.changedTouches[0]?.identifier !== t.identifier) {
        suppressCompatibilityClick();
        return;
      }
      active.current = { id: t.identifier, x: t.clientX, y: t.clientY, startT: Date.now(), moved: false };
    },
    [enabled, cancel, suppressCompatibilityClick],
  );

  const onTouchMove = useCallback(
    (e: ReactTouchEvent) => {
      const start = active.current;
      if (!enabled || !start) return;
      const t = e.touches.length === 1 ? e.touches[0] : undefined;
      if (!t || t.identifier !== start.id) { cancel(); return; }
      const dx = Math.abs(t.clientX - start.x);
      const dy = t.clientY - start.y;
      start.moved ||= Math.max(dx, Math.abs(dy)) >= 10;
      // Lock out a horizontal-dominant or reversed gesture; later diagonal
      // movement must not convert a scroll into navigation.
      if (dy >= 10 || (dx >= 10 && dx >= Math.abs(dy))) { cancel(); return; }
      const velocity = verticalPanVelocity(dy, Date.now() - start.startT);
      if (-dy >= dx * 1.5 &&
          shouldExpandFromUpwardPan(dy, velocity, expandThresholdPx, expandVelocityPxPerMs)) {
        suppressCompatibilityClick();
        active.current = null;
        onExpand();
      }
    },
    [enabled, expandThresholdPx, expandVelocityPxPerMs, onExpand, cancel, suppressCompatibilityClick],
  );

  const onTouchEnd = useCallback((e: ReactTouchEvent) => {
    const start = active.current;
    if (!start) return;
    if (e.touches.length !== 0 || e.changedTouches.length !== 1 ||
        e.changedTouches[0]?.identifier !== start.id || start.moved) {
      cancel();
      return;
    }
    active.current = null;
  }, [cancel]);

  const onPointerDown = useCallback((e: ReactPointerEvent) => {
    if (!enabled || (e.pointerType !== 'mouse' && e.pointerType !== 'pen')) return;
    // A fresh intentional non-touch press is not a touch compatibility click.
    active.current = null;
    suppressClickUntil.current = 0;
  }, [enabled]);

  const consumeSwipeClick = useCallback((keyboardOrAssistive = false) => {
    if (keyboardOrAssistive) return false;
    const suppressed = Date.now() < suppressClickUntil.current;
    suppressClickUntil.current = 0;
    return suppressed;
  }, []);

  return {
    onTouchStart,
    onTouchMove,
    onTouchEnd,
    onTouchCancel: cancel,
    onPointerDown,
    consumeSwipeClick,
  };
}
