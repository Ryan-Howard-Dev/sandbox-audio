/**
 * Play queue persistence — survives refresh, crash, and Android process kill.
 * Per-device local state; Connect peer-sync may override when active (see docs in sandboxLayer3).
 */

import { prefsGetItem, prefsSetItem, prefsRemoveItem } from './prefsStorage';
import type { AudioFsmState, MediaEnvelope, MediaProvider, MediaTransport } from './sandboxLayer1';
import type { StoredPlayHit } from './playHistory';
import {
  discardNonPersistableLastPlayIntent,
  isPersistablePlayIntent,
  loadLastPlayIntent,
} from './lastPlayIntent';

const PERSISTABLE_PLAYBACK_PROVIDERS: ReadonlySet<MediaProvider> = new Set([
  'local-vault',
  'stream-cache',
  'indexeddb',
  'blob',
]);

function hitToEnvelope(hit: StoredPlayHit): MediaEnvelope {
  return {
    envelopeId: hit.envelopeId,
    title: hit.title,
    artist: hit.artist,
    album: hit.album,
    url: hit.url ?? '',
    artworkUrl: hit.artworkUrl,
    provider: hit.provider ?? 'unknown',
    sourceId: hit.sourceId ?? hit.envelopeId,
    durationSeconds: hit.durationSeconds ?? 0,
    transport: hit.transport ?? 'element-src',
  };
}

/**
 * Strip session-ephemeral or non-persistable stream URLs after a hard reload so
 * executeTrack re-resolves instead of attaching a dead blob or stale HTTP URL.
 */
export function sanitizeRestoredEnvelope(env: MediaEnvelope): MediaEnvelope {
  const url = env.url?.trim() ?? '';
  if (!url) return env;

  if (env.provider === 'local-vault' && env.sourceId) {
    return env;
  }

  if (url.startsWith('blob:') || url.startsWith('data:')) {
    return { ...env, url: '' };
  }

  if (!PERSISTABLE_PLAYBACK_PROVIDERS.has(env.provider)) {
    return { ...env, url: '' };
  }

  return env;
}

/** Session marker — survives in-tab reload, cleared on Android force-stop / new WebView session. */
export const PLAYBACK_SESSION_KEY = 'sandbox_playback_session_v1';
const PAGE_UNLOAD_TS_KEY = 'sandbox_page_unload_ts';
const RELOAD_WINDOW_MS = 8000;

export const QUEUE_STATE_KEY = 'sandbox_play_queue_state_v1';
const LEGACY_LAST_QUEUE_KEY = 'sandbox_last_queue';

/** Keys wiped by Android WebView "Clear storage/data" (localStorage) or manual reset. */
export const PLAYBACK_PERSISTENCE_KEYS = [
  QUEUE_STATE_KEY,
  LEGACY_LAST_QUEUE_KEY,
  'sandbox_play_history',
  'sandbox_last_queue',
] as const;

/** True when the audio FSM is safe to persist as the active track (not mid-resolve). */
export function isStablePlaybackFsmState(state: AudioFsmState | string): boolean {
  return state === 'Ready' || state === 'Playing';
}

/** Only persist a current track id when playback reached a stable state. */
export function persistableCurrentTrackId(
  trackId: string | null | undefined,
  playbackState: AudioFsmState | string,
): string | null {
  if (!trackId?.trim()) return null;
  return isStablePlaybackFsmState(playbackState) ? trackId : null;
}

/** Full page reload (F5, Ctrl+Shift+R, location.reload()). */
export function isPageReloadNavigation(): boolean {
  if (typeof performance === 'undefined') return false;
  const entry = performance.getEntriesByType('navigation')[0] as
    | PerformanceNavigationTiming
    | undefined;
  if (entry?.type === 'reload') return true;
  const legacy = (performance as Performance & { navigation?: { type?: number } }).navigation;
  return legacy?.type === 1;
}

function readSessionItem(key: string): string | null {
  try {
    return sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeSessionItem(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    /* quota / private mode */
  }
}

function removeSessionItem(key: string): void {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** Record pagehide so the next load can detect reload when Navigation Timing is unreliable (Capacitor WebView). */
export function markPageUnloadForReloadDetection(): void {
  writeSessionItem(PAGE_UNLOAD_TS_KEY, String(Date.now()));
}

export function isLikelyPageReload(): boolean {
  if (isPageReloadNavigation()) return true;
  const raw = readSessionItem(PAGE_UNLOAD_TS_KEY);
  if (!raw) return false;
  const ts = parseInt(raw, 10);
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts < RELOAD_WINDOW_MS;
}

/** No prior in-tab playback session (cold WebView start, force-stop, or cleared session storage). */
export function isColdPlaybackStart(): boolean {
  return readSessionItem(PLAYBACK_SESSION_KEY) !== '1';
}

export function markActivePlaybackSession(): void {
  writeSessionItem(PLAYBACK_SESSION_KEY, '1');
}

export function clearActivePlaybackSession(): void {
  removeSessionItem(PLAYBACK_SESSION_KEY);
  removeSessionItem(PAGE_UNLOAD_TS_KEY);
}

/** Hard reload — never auto-attach the saved current track (native Exo may still reconcile). */
export function shouldSkipPlayerRestoreOnLoad(): boolean {
  return isLikelyPageReload();
}

/**
 * Whether to auto-load the saved current track into the player after queue rehydrate.
 * Cold start / process kill restores paused; hard reload stays fresh until reconcile.
 */
export function shouldAutoRestorePlayerOnLoad(persisted: PersistedQueueState): boolean {
  if (shouldSkipPlayerRestoreOnLoad()) return false;
  if (isColdPlaybackStart()) return false;
  if (!persisted.currentTrackId?.trim()) return false;
  return true;
}

/** Last-play metadata — only hydrate on in-session resume, not after force-stop. */
export function shouldRestoreLastPlayIntentOnLoad(): boolean {
  if (shouldSkipPlayerRestoreOnLoad()) return false;
  if (isColdPlaybackStart()) return false;
  const intent = loadLastPlayIntent();
  if (!intent || !isPersistablePlayIntent(intent)) return false;
  return true;
}

/** Drop saved current-track pointer so reload/cold start cannot resurrect a ghost player. */
export function clearPersistedCurrentTrack(): void {
  // Clear is an explicit intent, not a one-off write. Stale lifecycle getters
  // cannot reattach the player until a fresh explicit queue save.
  currentTrackCleared = true;
  if (lifecycleSnapshotSuppressed || pendingQueueRemovals.has(QUEUE_STATE_KEY)) return;
  if (pendingSave) {
    pendingSave = { ...pendingSave, state: withoutCurrentTrack(pendingSave.state) };
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    attemptPendingSave();
    return;
  }
  const raw = readPersistedRaw();
  if (!raw || (!raw.currentTrackId && !raw.currentTimeSeconds && !raw.wasPlaying)) return;
  pendingSave = { state: withoutCurrentTrack(raw), origin: 'lifecycle', preserveSavedAt: true };
  attemptPendingSave();
}

/** Remove queue + legacy playback persistence (Android clear app data wipes localStorage too). */
export function clearPlaybackPersistence(): void {
  clearPersistedQueue();
  for (const key of PLAYBACK_PERSISTENCE_KEYS) {
    if (key === QUEUE_STATE_KEY || key === LEGACY_LAST_QUEUE_KEY) continue;
    prefsRemoveItem(key);
  }
  clearActivePlaybackSession();
}

let restoreGuardInstalled = false;

/**
 * Call once at app boot (before React). Skips player restore after reload/cold start
 * and registers pagehide for reload heuristics on Capacitor/Android WebView.
 */
export function initPlaybackRestoreGuard(): void {
  if (typeof window === 'undefined' || restoreGuardInstalled) return;
  restoreGuardInstalled = true;

  if (isColdPlaybackStart()) {
    discardNonPersistableLastPlayIntent();
  }

  if (isLikelyPageReload() || isColdPlaybackStart()) {
    clearPersistedCurrentTrack();
  }

  window.addEventListener('pagehide', markPageUnloadForReloadDetection);
}
export const QUEUE_STATE_SCHEMA_VERSION = 1;

export type RepeatMode = 'none' | 'one' | 'all';

/** Minimal track reference — full envelopes rehydrated via locker / play history on load. */
export type PersistedTrackRef = {
  envelopeId: string;
  sourceId?: string;
  provider?: MediaProvider;
  transport?: MediaTransport;
  title: string;
  artist: string;
  album?: string;
  durationSeconds?: number;
  artworkUrl?: string;
};

export type PersistedQueueState = {
  version: typeof QUEUE_STATE_SCHEMA_VERSION;
  savedAt: number;
  playQueue: PersistedTrackRef[];
  queueIndex: number;
  shuffleOn: boolean;
  repeatMode: RepeatMode;
  currentTrackId: string | null;
  currentTimeSeconds: number;
  wasPlaying: boolean;
};

export type QueueSaveInput = {
  playQueue: MediaEnvelope[];
  queueIndex: number;
  shuffleOn: boolean;
  repeatMode: RepeatMode;
  currentTrackId: string | null;
  currentTimeSeconds: number;
  wasPlaying: boolean;
};

export type QueueRestoreResult = {
  playQueue: MediaEnvelope[];
  queueIndex: number;
  shuffleOn: boolean;
  repeatMode: RepeatMode;
  currentTrackId: string | null;
  currentTimeSeconds: number;
  wasPlaying: boolean;
};

const SAVE_DEBOUNCE_MS = 400;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;
type PendingQueueSave = { state: PersistedQueueState; origin: 'explicit' | 'lifecycle'; preserveSavedAt?: true };
let pendingSave: PendingQueueSave | null = null;
// Explicit clear-current survives any number of stale lifecycle flushes.
let currentTrackCleared = false;
// An explicit empty queue wins over stale lifecycle snapshots until a new save.
let lifecycleSnapshotSuppressed = false;
// Removal is also a persistence operation: retain denied keys for an existing
// flush, but cancel the current-key deletion when a fresh explicit save wins.
const pendingQueueRemovals = new Set<string>();
let lifecycleInstalled = false;
let lifecycleGetState: (() => QueueSaveInput | null) | null = null;

/**
 * Never persist base64 `data:`/`blob:` artwork in the queue state. Locker tracks carry embedded
 * cover art as multi-hundred-KB data URLs; a full radio/album queue of those overflowed
 * localStorage (QuotaExceededError), which silently broke queue+state saves and cascaded into
 * flaky playback. Only lightweight URL references are kept; real art is re-resolved on load.
 */
function persistableArtworkUrl(url: string | undefined): string | undefined {
  if (!url) return undefined;
  return url.startsWith('data:') || url.startsWith('blob:') ? undefined : url;
}

export function envelopeToTrackRef(env: MediaEnvelope): PersistedTrackRef {
  return {
    envelopeId: env.envelopeId,
    sourceId: env.sourceId,
    provider: env.provider,
    transport: env.transport,
    title: env.title,
    artist: env.artist,
    album: env.album,
    durationSeconds: env.durationSeconds,
    artworkUrl: persistableArtworkUrl(env.artworkUrl),
  };
}

export function trackRefToEnvelope(ref: PersistedTrackRef): MediaEnvelope {
  return {
    envelopeId: ref.envelopeId,
    title: ref.title,
    artist: ref.artist,
    album: ref.album,
    url: '',
    durationSeconds: ref.durationSeconds ?? 0,
    provider: ref.provider ?? 'unknown',
    transport: ref.transport ?? 'element-src',
    sourceId: ref.sourceId ?? ref.envelopeId,
    artworkUrl: ref.artworkUrl,
  };
}

function clampQueueIndex(index: number, length: number): number {
  if (length <= 0) return 0;
  return Math.max(0, Math.min(index, length - 1));
}

function writeRawState(state: PersistedQueueState): boolean {
  try {
    const ok = prefsSetItem(QUEUE_STATE_KEY, JSON.stringify(state));
    if (!ok) {
      console.warn('[Sandbox] queue state not saved (storage quota or private mode)');
    }
    return ok;
  } catch (err) {
    console.warn('[Sandbox] queue state write failed:', err);
    return false;
  }
}

function buildPersistedState(input: QueueSaveInput): PersistedQueueState {
  const playQueue = input.playQueue.map(envelopeToTrackRef);
  return {
    version: QUEUE_STATE_SCHEMA_VERSION,
    savedAt: Date.now(),
    playQueue,
    queueIndex: clampQueueIndex(input.queueIndex, playQueue.length),
    shuffleOn: input.shuffleOn,
    repeatMode: input.repeatMode,
    currentTrackId: input.currentTrackId,
    currentTimeSeconds: Math.max(0, input.currentTimeSeconds),
    wasPlaying: input.wasPlaying,
  };
}

function readPersistedRaw(): PersistedQueueState | null {
  const raw = prefsGetItem(QUEUE_STATE_KEY);
  if (!raw) return migrateLegacyLastQueue();
  try {
    const parsed = JSON.parse(raw) as PersistedQueueState;
    if (parsed?.version !== QUEUE_STATE_SCHEMA_VERSION) return null;
    if (!Array.isArray(parsed.playQueue)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/** Upgrade v0 `sandbox_last_queue` (full envelopes) into schema v1. */
function migrateLegacyLastQueue(): PersistedQueueState | null {
  const raw = prefsGetItem(LEGACY_LAST_QUEUE_KEY);
  if (!raw || raw === '[]') return null;
  try {
    const queue = JSON.parse(raw) as MediaEnvelope[];
    if (!Array.isArray(queue) || queue.length === 0) return null;
    const refs = queue.map(envelopeToTrackRef);
    const state: PersistedQueueState = {
      version: QUEUE_STATE_SCHEMA_VERSION,
      savedAt: Date.now(),
      playQueue: refs,
      queueIndex: 0,
      shuffleOn: false,
      repeatMode: 'none',
      currentTrackId: refs[0]?.envelopeId ?? null,
      currentTimeSeconds: 0,
      wasPlaying: false,
    };
    writeRawState(state);
    return state;
  } catch {
    return null;
  }
}

export function loadQueueState(): PersistedQueueState | null {
  return readPersistedRaw();
}

export type RehydrateContext = {
  lockerEnvelopes: MediaEnvelope[];
  playHistory: StoredPlayHit[];
};

type RehydratedTrackRef = { envelope: MediaEnvelope | null; sourceVerified: boolean };

/** Per-restore lookup only: preserve insertion order, duplicates and fresh context. */
function createRehydrateLookup(ctx: RehydrateContext, useIndex: boolean) {
  let bySource: Map<string, MediaEnvelope[]> | undefined;
  let byDisplay: Map<string, MediaEnvelope> | undefined;
  let historyByDisplay: Map<string, StoredPlayHit[]> | undefined;

  return {
    lockerBySource(source: string): MediaEnvelope[] {
      if (!useIndex) return ctx.lockerEnvelopes.filter((entry) => entry.sourceId === source);
      if (!bySource) {
        bySource = new Map();
        for (const entry of ctx.lockerEnvelopes) {
          const key = entry.sourceId;
          const bucket = bySource.get(key);
          if (bucket) bucket.push(entry);
          else bySource.set(key, [entry]);
        }
      }
      return bySource.get(source) ?? [];
    },
    lockerByDisplay(id: string): MediaEnvelope | undefined {
      if (!useIndex) return ctx.lockerEnvelopes.find((entry) => entry.envelopeId === id);
      if (!byDisplay) {
        byDisplay = new Map();
        for (const entry of ctx.lockerEnvelopes) {
          if (!byDisplay.has(entry.envelopeId)) byDisplay.set(entry.envelopeId, entry);
        }
      }
      return byDisplay.get(id);
    },
    historyByDisplay(id: string): StoredPlayHit[] {
      if (!useIndex) return ctx.playHistory.filter((hit) => hit.envelopeId === id);
      if (!historyByDisplay) {
        historyByDisplay = new Map();
        for (const hit of ctx.playHistory) {
          const key = hit.envelopeId;
          const bucket = historyByDisplay.get(key);
          if (bucket) bucket.push(hit);
          else historyByDisplay.set(key, [hit]);
        }
      }
      return historyByDisplay.get(id) ?? [];
    },
  };
}

function rehydrateTrackRef(
  ref: PersistedTrackRef,
  lookup: ReturnType<typeof createRehydrateLookup>,
): RehydratedTrackRef {
  const fallback = (): RehydratedTrackRef => ({
    envelope: ref.title?.trim() ? trackRefToEnvelope(ref) : null,
    sourceVerified: false,
  });
  const agrees = (env: MediaEnvelope): boolean =>
    Boolean(ref.provider && ref.provider !== 'unknown' && ref.sourceId?.trim() &&
      env.provider === ref.provider && env.sourceId === ref.sourceId);

  // Locker identities are provider/source pairs. A reused display id must not
  // outrank the original local source, and duplicate source matches are ambiguous.
  if (ref.provider === 'local-vault' && ref.sourceId?.trim()) {
    const matches = lookup.lockerBySource(ref.sourceId).filter(agrees);
    if (matches.length === 1) return { envelope: matches[0], sourceVerified: true };
    return fallback();
  }

  // A known original source must outrank a reused display id for non-local
  // tracks too. A same-source locker alias can still provide offline playback,
  // but a contradictory source must never replace the queue entry.
  const knownSource = ref.sourceId?.trim() ? ref.sourceId : undefined;
  let locker: MediaEnvelope | undefined;
  if (knownSource) {
    const matches = lookup.lockerBySource(knownSource);
    const exact = matches.filter(agrees);
    // Prefer the unique original provider/source; if that is absent, retain a
    // unique same-source offline alias without claiming provider verification.
    if (exact.length === 1) locker = exact[0];
    else if (exact.length > 1 || matches.length > 1) return fallback();
    else if (matches.length === 1) locker = matches[0];
  } else {
    // Older saved references without source identity retain the old display-id
    // resolution, but cannot carry a verified position.
    locker = lookup.lockerByDisplay(ref.envelopeId);
  }
  if (locker) return { envelope: locker, sourceVerified: agrees(locker) && locker.envelopeId === ref.envelopeId };

  const historyMatches = lookup.historyByDisplay(ref.envelopeId).filter((h) =>
    !knownSource || (h.sourceId ?? h.envelopeId) === knownSource,
  );
  const history = knownSource && ref.provider && ref.provider !== 'unknown'
    ? historyMatches.find((h) => h.provider === ref.provider) ?? historyMatches[0]
    : historyMatches[0];
  if (history) {
    const envelope = sanitizeRestoredEnvelope(hitToEnvelope(history));
    return { envelope, sourceVerified: agrees(envelope) };
  }

  return fallback();
}

export function rehydrateQueueState(
  state: PersistedQueueState | null,
  ctx: RehydrateContext,
): QueueRestoreResult | null {
  if (!state || state.playQueue.length === 0) return null;

  const lookup = createRehydrateLookup(ctx, state.playQueue.length > 1);
  const playQueue: MediaEnvelope[] = [];
  // Track where each original index landed (or -1 if its ref failed to rehydrate) so a saved
  // queueIndex can be remapped correctly when earlier/other entries are dropped — a plain
  // length-clamp would silently point at the wrong track once the array has shifted.
  const originalToNewIndex: number[] = [];
  const originalSourceVerified: boolean[] = [];
  for (const ref of state.playQueue) {
    const { envelope: env, sourceVerified } = rehydrateTrackRef(ref, lookup);
    originalSourceVerified.push(sourceVerified);
    if (env) {
      originalToNewIndex.push(playQueue.length);
      playQueue.push(env);
    } else {
      originalToNewIndex.push(-1);
    }
  }
  if (playQueue.length === 0) return null;

  const savedCurrent = state.currentTrackId;
  const originalIndexClamped = Math.max(
    0,
    Math.min(state.queueIndex, state.playQueue.length - 1),
  );
  const remapped = originalToNewIndex[originalIndexClamped];
  let queueIndex =
    remapped != null && remapped >= 0
      ? remapped
      : clampQueueIndex(state.queueIndex, playQueue.length);
  let restoredSavedCurrent = false;
  if (savedCurrent) {
    // Resolve the unique original saved reference, not an unrelated rehydrated
    // entry that happens to reuse its envelope id. Legacy incomplete or duplicate
    // identities cannot safely carry a playback offset.
    const originalIndices = state.playQueue.flatMap((ref, i) =>
      ref.envelopeId === savedCurrent ? [i] : [],
    );
    if (originalIndices.length === 1) {
      const originalIndex = originalIndices[0];
      const ref = state.playQueue[originalIndex];
      const mappedIndex = originalToNewIndex[originalIndex];
      const resolved = mappedIndex != null && mappedIndex >= 0 ? playQueue[mappedIndex] : undefined;
      if (originalSourceVerified[originalIndex] && ref.provider && ref.provider !== 'unknown' && ref.sourceId?.trim() &&
          resolved && resolved.provider === ref.provider && resolved.sourceId === ref.sourceId &&
          (resolved.envelopeId === savedCurrent || ref.provider === 'local-vault')) {
        queueIndex = mappedIndex;
        restoredSavedCurrent = true;
      }
    }
  }

  const currentTrackId = playQueue[queueIndex]?.envelopeId ?? null;

  return {
    playQueue,
    queueIndex,
    shuffleOn: state.shuffleOn,
    repeatMode: state.repeatMode,
    currentTrackId,
    // The saved playback position belongs only to the saved current envelope.
    // A fallback queue entry must begin at its own start, never at another track's offset.
    currentTimeSeconds: restoredSavedCurrent ? state.currentTimeSeconds : 0,
    wasPlaying: false,
  };
}

/** Keep a failed snapshot pending for the next existing save/flush, never a retry loop. */
function attemptPendingSave(): void {
  const input = pendingSave;
  if (!input) return;
  const state = input.preserveSavedAt ? input.state : { ...input.state, savedAt: Date.now() };
  if (writeRawState(state) && pendingSave === input) {
    pendingSave = null;
  }
}

function withoutCurrentTrack(state: PersistedQueueState): PersistedQueueState {
  return { ...state, currentTrackId: null, currentTimeSeconds: 0, wasPlaying: false };
}

export function saveQueueState(input: QueueSaveInput, options?: { immediate?: boolean }): void {
  if (input.playQueue.length === 0) {
    clearPersistedQueue();
    return;
  }

  lifecycleSnapshotSuppressed = false;
  currentTrackCleared = false;
  pendingQueueRemovals.delete(QUEUE_STATE_KEY);
  pendingSave = { state: buildPersistedState(input), origin: 'explicit' };
  if (options?.immediate) {
    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    attemptPendingSave();
    return;
  }

  if (debounceTimer) clearTimeout(debounceTimer);
  debounceTimer = setTimeout(() => {
    debounceTimer = null;
    attemptPendingSave();
  }, SAVE_DEBOUNCE_MS);
}

export function flushQueueState(): void {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  // Explicit pending state is higher authority than a potentially stale getter.
  if (pendingSave?.origin === 'explicit') {
    attemptPendingQueueRemovals();
    attemptPendingSave();
    return;
  }
  if (!lifecycleSnapshotSuppressed && lifecycleGetState) {
    const snapshot = lifecycleGetState();
    if (snapshot) {
      if (snapshot.playQueue.length === 0) {
        // An available, explicitly empty snapshot supersedes old lifecycle-only
        // pending state. A null getter instead means unavailable; retain it.
        // Preserve the original boot-time empty/no-pending behaviour: only a
        // known failed lifecycle snapshot establishes a supersession here.
        if (pendingSave?.origin === 'lifecycle') {
          // The authoritative empty snapshot is a queue clear. Retain its
          // tombstone against subsequent stale getters, even if removal fails.
          clearPersistedQueue();
          return;
        }
        attemptPendingQueueRemovals();
        return;
      }
      pendingQueueRemovals.delete(QUEUE_STATE_KEY);
      const state = buildPersistedState(snapshot);
      pendingSave = { state: currentTrackCleared ? withoutCurrentTrack(state) : state, origin: 'lifecycle' };
    }
  }
  // Refresh a lifecycle-origin failure from the latest available getter; if
  // absent, retry the retained state. Never schedule a retry loop.
  attemptPendingQueueRemovals();
  attemptPendingSave();
}

export function clearPersistedQueue(): void {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = null;
  }
  pendingSave = null;
  lifecycleSnapshotSuppressed = true;
  currentTrackCleared = true;
  pendingQueueRemovals.add(QUEUE_STATE_KEY);
  pendingQueueRemovals.add(LEGACY_LAST_QUEUE_KEY);
  attemptPendingQueueRemovals();
}

function attemptPendingQueueRemovals(): void {
  for (const key of [...pendingQueueRemovals]) {
    try {
      prefsRemoveItem(key);
      pendingQueueRemovals.delete(key);
    } catch (err) {
      console.warn('[Sandbox] queue state removal failed:', err);
    }
  }
}

function onLifecycleFlush(): void {
  flushQueueState();
}

/** Register visibility / pagehide flush hooks. Call once from the shell. */
export function initQueuePersistenceLifecycle(getState: () => QueueSaveInput | null): () => void {
  lifecycleGetState = getState;
  if (lifecycleInstalled) {
    return () => {
      lifecycleGetState = null;
    };
  }
  lifecycleInstalled = true;

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') onLifecycleFlush();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', onLifecycleFlush);

  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', onLifecycleFlush);
    lifecycleGetState = null;
    lifecycleInstalled = false;
  };
}

/** Minimal queue for Home "Resume Queue" before full rehydrate completes. */
export function loadPersistedQueueShell(): MediaEnvelope[] {
  const state = loadQueueState();
  if (!state?.playQueue.length) return [];
  return state.playQueue.map(trackRefToEnvelope);
}
