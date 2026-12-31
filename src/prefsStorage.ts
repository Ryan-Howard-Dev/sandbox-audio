/**
 * Routes non-secret UI prefs to localStorage or sessionStorage per Defense → Data Persistence.
 */

// Keep this leaf module free of the security/client dependency graph: strict playback imports it.
export const DATA_PERSISTENCE_KEY = 'sandbox_data_persistence';

/** Read the non-secret persistence flag with the same defaults as Defense settings. */
export function loadDataPersistence(): boolean {
  try {
    const value = localStorage.getItem(DATA_PERSISTENCE_KEY);
    return value === null ? true : value === 'true';
  } catch {
    return true;
  }
}

/** Keys that follow Data Persistence (theme + playback prefs). */
export const PERSISTED_PREF_KEYS = [
  'sandbox_fidelity_policy',
  'sandbox_is_casting',
  'sandbox_gapless',
  'sandbox_crossfade',
  'sandbox_device_capacity',
  'sandbox_stream_cache_enabled',
  'sandbox_stream_cache_limit_mb',
  'sandbox_aggressive_offline_cache',
  'sandbox_aggressive_cache_max_mb',
  'sandbox_network_sync',
  'sandbox_connect_role',
  'sandbox_connect_device_id',
  'sandbox_connect_device_name',
  'sandbox_connect_setup_done',
  'sandbox_theme_tone',
  'sandbox_language',
  'sandbox_accent_hex',
  'sandbox_font',
  'sandbox_border_radius',
  'cardScale',
  'sandbox_engine_theme_v1',
  'isProAudioEnabled',
  'sandbox_podcasts_enabled',
  'sandbox_podcast_library',
  'sandbox_podcast_resume',
  'sandbox_podcast_playback_state_v1',
  'sandbox_audiobook_progress_v1',
  'sandbox_tier34_backend_url',
  'sandbox_search_sort_order',
  'sandbox_search_history_v1',
  'sandbox_download_tier_pref',
  'sandbox_platform_typography',
  'sandbox_locker_sync_settings',
  'sandbox_locker_view_prefs_v1',
  'sandbox_collection_preferred_editions',
  'sandbox_playback_volume',
  'sandbox_audiophile_enabled',
  'sandbox_audiophile_device_id',
  'sandbox_audiophile_exclusive',
  'sandbox_android_native_playback',
  'sandbox_android_native_playback_experimental',
  'sandbox_android_webview_crossfade',
  'sandbox_sleep_timer',
  'sandbox_wake_alarm',
  'sandbox_car_mode_enabled',
  'sandbox_car_mode_auto_offer',
  'sandbox_car_mode_offer_dismissed',
  'sandbox_air_gap_mode',
  'sandbox_play_queue_state_v1',
  'sandbox_last_queue',
  'sandbox_vinyl_visual_settings_v1',
  'sandbox_hero_display',
  'sandbox_onboarding_complete',
  'sandbox_onboarding_taste_seeds_v1',
  'sandbox_server_setup_complete_v1',
  'sandbox_tauri_cast_guidance_dismissed',
  'sandbox_tauri_cast_guidance_requested',
  'sandbox_locker_root',
  'sandbox_server_mode',
  'sandbox_server_remote_url',
  'sandbox_server_download_to_locker',
  'sandbox_server_auto_start',
  'sandbox_device_secret_sync_enabled',
  'sandbox_taste_profile_v1',
  'sandbox_liked_envelopes_v1',
  'sandbox_layer4_playlists',
] as const;

export type PersistedPrefKey = (typeof PERSISTED_PREF_KEYS)[number];

function prefStore(): Storage {
  return loadDataPersistence() ? localStorage : sessionStorage;
}

function otherStore(primary: Storage): Storage {
  return primary === localStorage ? sessionStorage : localStorage;
}

export function prefsGetItem(key: string): string | null {
  try {
    const primary = prefStore();
    const v = primary.getItem(key);
    if (v !== null) return v;
    return otherStore(primary).getItem(key);
  } catch {
    return null;
  }
}

/** Distinguish a genuinely absent preference from denied access before a read-modify-write. */
export function prefsReadItemChecked(key: string): { ok: true; value: string | null } | { ok: false; value: null } {
  try {
    const persistence = localStorage.getItem(DATA_PERSISTENCE_KEY);
    const primary = persistence === null || persistence === 'true' ? localStorage : sessionStorage;
    const value = primary.getItem(key);
    return { ok: true, value: value ?? otherStore(primary).getItem(key) };
  } catch {
    return { ok: false, value: null };
  }
}

/** Prefixes of non-essential cached data that can be evicted to recover from a full store. */
const FIRST_RUN_EVICTABLE_CACHE_PREFIXES = [
  'sandbox_discovery_cache:',
  'sandbox_explore_cache',
  'sandbox_catalog_cache',
  'sandbox_catalog_search_cache_v1:',
];
const EVICTABLE_KEY_PREFIXES = FIRST_RUN_EVICTABLE_CACHE_PREFIXES;

/** Evict non-essential cache keys when the store is full, so essential writes can proceed. */
function evictNonEssential(store: Storage, prefixes = EVICTABLE_KEY_PREFIXES): number {
  let removed = 0;
  try {
    const keys: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && prefixes.some((p) => k.startsWith(p))) keys.push(k);
    }
    for (const k of keys) {
      store.removeItem(k);
      removed += 1;
    }
  } catch {
    /* ignore */
  }
  return removed;
}

// For first-run recovery, preserve legacy playback queue state as user data.
function trySetFirstRunStoreItem(store: Storage, key: string, value: string): boolean {
  try {
    store.setItem(key, value);
    return true;
  } catch (error) {
    if (!(error instanceof DOMException) || error.name !== 'QuotaExceededError') return false;
    try {
      if (evictNonEssential(store, FIRST_RUN_EVICTABLE_CACHE_PREFIXES) === 0) return false;
      store.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }
}

/** Keep first-run flags durable even when a disposable cache fills localStorage. */
export function trySetDurablePrefItem(key: string, value: string): boolean {
  try {
    return trySetFirstRunStoreItem(localStorage, key, value) && localStorage.getItem(key) === value;
  } catch {
    return false;
  }
}

/** Preserve the existing session-only fallback without risking playback queue eviction. */
export function trySetSessionFirstRunPrefItem(key: string, value: string): boolean {
  if (loadDataPersistence()) return false;
  try {
    if (!trySetFirstRunStoreItem(sessionStorage, key, value) || sessionStorage.getItem(key) !== value) return false;
    try { localStorage.removeItem(key); } catch { /* ignore */ }
    return true;
  } catch {
    return false;
  }
}

export function prefsSetItem(key: string, value: string): boolean {
  const primary = prefStore();
  const secondary = otherStore(primary);
  try {
    primary.setItem(key, value);
    try {
      secondary.removeItem(key);
    } catch {
      /* ignore secondary cleanup failure */
    }
    return true;
  } catch (err) {
    // Likely QuotaExceededError — evict non-essential caches and retry once so essential
    // state (queue, settings, taste) can still be saved instead of silently failing.
    if (err instanceof DOMException && err.name === 'QuotaExceededError' && evictNonEssential(primary) > 0) {
      try {
        primary.setItem(key, value);
        return true;
      } catch {
        /* still failed — fall through */
      }
    }
    console.warn('[Sandbox] prefsSetItem failed:', key, err);
    return false;
  }
}

/**
 * Coordinated server preferences: snapshot both stores before mutation, verify
 * every write/removal, and restore attempted keys on failure. These writes
 * never evict cache or user data. Web Storage has no multi-key transaction;
 * callers must fail closed if a rollback itself cannot be verified.
 */
export function prefsWriteBatchChecked(changes: Readonly<Record<string, string | null>>): { ok: boolean; rollbackOk: boolean } {
  type Operation = { store: Storage; key: string; before: string | null; after: string | null };
  const operations: Operation[] = [];
  const attempted: Operation[] = [];
  const write = (store: Storage, key: string, value: string | null) => {
    if (value === null) store.removeItem(key);
    else store.setItem(key, value);
  };
  try {
    const persistence = localStorage.getItem(DATA_PERSISTENCE_KEY);
    const primary = persistence === null || persistence === 'true' ? localStorage : sessionStorage;
    const secondary = otherStore(primary);
    for (const [key, after] of Object.entries(changes)) {
      operations.push({ store: primary, key, before: primary.getItem(key), after });
      operations.push({ store: secondary, key, before: secondary.getItem(key), after: null });
    }
    // Clean up secondary mirrors before committing primary canonical values.
    // The caller supplies the authoritative mode last, so a failed earlier
    // removal or derived write cannot emit an uncommitted new mode.
    const ordered = [...operations.filter(op => op.store === secondary),
      ...operations.filter(op => op.store === primary)];
    for (const op of ordered) {
      if (op.before === op.after) continue;
      attempted.push(op);
      write(op.store, op.key, op.after);
      if (op.store.getItem(op.key) !== op.after) throw new Error('Preference write was not confirmed');
    }
    for (const op of operations) {
      if (op.store.getItem(op.key) !== op.after) throw new Error('Preference batch was not confirmed');
    }
    return { ok: true, rollbackOk: true };
  } catch {
    let rollbackOk = true;
    for (const op of attempted.reverse()) {
      try {
        let needsRestore = true;
        try { needsRestore = op.store.getItem(op.key) !== op.before; } catch { /* known preimage can still be restored */ }
        if (needsRestore) write(op.store, op.key, op.before);
        if (op.store.getItem(op.key) !== op.before) rollbackOk = false;
      } catch { rollbackOk = false; }
    }
    return { ok: false, rollbackOk };
  }
}

export function prefsRemoveItem(key: string): void {
  localStorage.removeItem(key);
  sessionStorage.removeItem(key);
}

/** Migrate prefs between stores when Data Persistence toggles. */
export function migratePrefsOnPersistenceChange(enabled: boolean): void {
  const to = enabled ? localStorage : sessionStorage;
  const from = enabled ? sessionStorage : localStorage;
  for (const key of PERSISTED_PREF_KEYS) {
    // First-run completion flags are deliberately durable, even when other
    // preferences become session-only. Recover an old session-only flag first.
    if (key === 'sandbox_onboarding_complete' || key === 'sandbox_server_setup_complete_v1') {
      const legacy = sessionStorage.getItem(key);
      if (legacy !== null && (localStorage.getItem(key) !== null || trySetDurablePrefItem(key, legacy))) {
        sessionStorage.removeItem(key);
      }
      continue;
    }
    const v = from.getItem(key);
    if (v !== null) {
      to.setItem(key, v);
      from.removeItem(key);
    }
  }
}
