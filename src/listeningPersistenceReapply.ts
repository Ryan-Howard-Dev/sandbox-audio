import { loadSecuritySettings } from './securitySettings';

/** Only existing non-secret listening metadata covered by Data Persistence. */
const LISTENING_KEYS = [
  'sandbox_podcast_library',
  'sandbox_podcast_resume',
  'sandbox_podcast_playback_state_v1',
  'sandbox_audiobook_progress_v1',
] as const;
type ListeningKey = (typeof LISTENING_KEYS)[number];
type CopySnapshot = { key: ListeningKey; durable: string | null; session: string | null };

export type LegacyListeningReview = {
  status: 'ready' | 'none' | 'conflict' | 'wrong-mode' | 'unavailable';
  remaining: number | null;
  conflicts: number;
  snapshot: readonly CopySnapshot[];
};

export type LegacyListeningResult = {
  status: 'complete' | 'cancelled' | 'blocked' | 'changed' | 'partial';
  moved: number;
  remaining: number | null;
  conflicts: number;
};

/** Read only; never migrates or clears existing records. */
export function reviewLegacyListeningStorage(): LegacyListeningReview {
  try {
    if (loadSecuritySettings().dataPersistence) {
      return { status: 'wrong-mode', remaining: null, conflicts: 0, snapshot: [] };
    }
    const snapshot = LISTENING_KEYS.map((key) => ({
      key,
      durable: localStorage.getItem(key),
      session: sessionStorage.getItem(key),
    }));
    const remaining = snapshot.filter(({ durable }) => durable !== null).length;
    const conflicts = snapshot.filter(({ durable, session }) =>
      durable !== null && session !== null && durable !== session
    ).length;
    return {
      status: conflicts > 0 ? 'conflict' : remaining > 0 ? 'ready' : 'none',
      remaining,
      conflicts,
      snapshot,
    };
  } catch {
    return { status: 'unavailable', remaining: null, conflicts: 0, snapshot: [] };
  }
}

function identicalSnapshot(a: readonly CopySnapshot[], b: readonly CopySnapshot[]): boolean {
  return a.length === b.length && a.every((entry, index) => {
    const other = b[index];
    return entry.key === other.key && entry.durable === other.durable && entry.session === other.session;
  });
}

function outcome(status: LegacyListeningResult['status'], moved: number): LegacyListeningResult {
  const current = reviewLegacyListeningStorage();
  return { status, moved, remaining: current.remaining, conflicts: current.conflicts };
}

/**
 * Explicitly confirmed, listening-only reapplication of session-only storage.
 * Refuse all moves for a conflict or changed snapshot. For each safe key, verify the
 * session copy before removing the durable duplicate. Stop at the first failure.
 * Existing ordinary setting migration and read fallback are not changed.
 */
export function reapplyLegacyListeningStorage(
  reviewed: LegacyListeningReview, confirmed: boolean,
): LegacyListeningResult {
  if (!confirmed) return outcome('cancelled', 0);
  const current = reviewLegacyListeningStorage();
  if (reviewed.status !== 'ready' || current.status !== 'ready') return outcome('blocked', 0);
  if (!identicalSnapshot(reviewed.snapshot, current.snapshot)) return outcome('changed', 0);
  let moved = 0;
  for (const entry of current.snapshot) {
    if (entry.durable === null) continue;
    try {
      // Recheck mode and both copies immediately before this specific move.
      if (loadSecuritySettings().dataPersistence ||
          localStorage.getItem(entry.key) !== entry.durable ||
          sessionStorage.getItem(entry.key) !== entry.session) {
        return outcome(moved > 0 ? 'partial' : 'changed', moved);
      }
      if (entry.session === null) sessionStorage.setItem(entry.key, entry.durable);
      // No removal without an exact retained replica and unchanged durable copy.
      if (sessionStorage.getItem(entry.key) !== entry.durable ||
          localStorage.getItem(entry.key) !== entry.durable) {
        return outcome('partial', moved);
      }
      localStorage.removeItem(entry.key);
      if (localStorage.getItem(entry.key) !== null) return outcome('partial', moved);
      moved += 1;
    } catch {
      return outcome('partial', moved);
    }
  }
  const final = reviewLegacyListeningStorage();
  return {
    status: final.status === 'none' ? 'complete' : 'partial',
    moved,
    remaining: final.remaining,
    conflicts: final.conflicts,
  };
}
