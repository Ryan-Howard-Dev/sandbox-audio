/**
 * Gate heavy vault / native work until the shell is interactive.
 * Releases on first pointer/touch/keydown or after 30s idle (whichever comes first).
 */

let uiInteractive = false;
let releaseScheduled = false;
let releaseCleanup: (() => void) | undefined;
const waiters = new Set<() => void>();

function releaseBootGate(): void {
  if (uiInteractive) return;
  uiInteractive = true;
  const cleanup = releaseCleanup;
  releaseCleanup = undefined;
  try {
    cleanup?.();
  } finally {
    for (const resolve of waiters) resolve();
    waiters.clear();
  }
}

/** True after first user interaction or the 30s boot idle timeout. */
export function isBootUiInteractive(): boolean {
  return uiInteractive;
}

/** Resolves when the UI is safe for heavy locker heal / native probes. */
export function whenBootUiInteractive(): Promise<void> {
  if (uiInteractive) return Promise.resolve();
  return new Promise((resolve) => {
    waiters.add(resolve);
  });
}

/** Run work after first interaction or 30s idle — never blocks initial taps. */
export function runAfterBootInteractive(task: () => void | Promise<void>): void {
  void whenBootUiInteractive().then(() => task());
}

/** Device stress / E2E deep links — unblocks vault heal without waiting for idle timeout. */
export function markBootInteractiveFromAutomation(): void {
  releaseBootGate();
}

/** E2E-only: automation deep links count as "interactive" so probes can run after bootstrap. */
export function releaseBootGateForE2e(): void {
  releaseBootGate();
}

/** Install listeners once at app start (main.tsx). */
export function initBootInteractivityGate(): void {
  if (typeof window === 'undefined' || releaseScheduled || uiInteractive) return;
  releaseScheduled = true;

  const target = window;
  const inputEvents = ['pointerdown', 'touchstart', 'keydown'] as const;

  for (const event of inputEvents) {
    target.addEventListener(event, releaseBootGate, { capture: true, passive: true });
  }

  const timeout = target.setTimeout(releaseBootGate, 30_000);
  releaseCleanup = () => {
    // Cleanup is best-effort: one faulty host method must not prevent
    // removal of other resources or completion of queued boot work.
    for (const event of inputEvents) {
      try {
        target.removeEventListener(event, releaseBootGate, true);
      } catch {
        // A stale callback is harmless after the one-shot gate is released.
      }
    }
    try {
      target.clearTimeout(timeout);
    } catch {
      // The host may still fire the timeout; releaseBootGate is idempotent.
    }
  };
}
