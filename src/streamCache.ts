/**
 * Ephemeral stream cache — temporary local audio blobs for replay without
 * re-resolving or full Locker download (no credits/metadata enrichment).
 */

import type { MediaEnvelope } from './sandboxLayer1';
import { fetchWithTimeout } from './fetchWithTimeout';
import { isCatalogPreviewUrl } from './displaySanitize';
import { getNetworkPlayPolicy } from './networkPlayPolicy';
import {
  loadAggressiveCacheMaxMb,
  loadAggressiveOfflineCacheEnabled,
  loadStreamCacheEnabled,
  loadStreamCacheLimitMb,
  MOBILE_RESOLUTION_CACHE_TTL_MS,
  STREAM_CACHE_TTL_MS,
} from './sandboxSettings';
import {
  appendSandboxClientQuery,
  getTier34BaseUrl,
  sandboxStreamFetchInit,
} from './tier34/client';

const DB_NAME = 'SandboxStreamCache';
const STORE_NAME = 'tracks';
const AUDIO_FETCH_TIMEOUT_MS = 180_000;
const PREFETCH_FETCH_TIMEOUT_MS = 600_000;

export type PrefetchProgressCallback = (progress: number, phase: 'probe' | 'download') => void;

export type AggressivePrefetchResult =
  | { ok: true; envelope: MediaEnvelope; fromCache: boolean }
  | { ok: false; reason: 'disabled' | 'local' | 'too_large' | 'fetch_failed' | 'no_url' };

export type StreamCacheEntry = {
  id: string;
  title: string;
  artist: string;
  album?: string;
  audioBlob: Blob;
  cachedAt: number;
  lastPlayedAt: number;
  sizeBytes: number;
  sourceTier?: string;
  expiresAt: number;
  mimeType?: string;
  durationSeconds?: number;
  artworkUrl?: string;
};

export type StreamCacheUsage = {
  bytes: number;
  trackCount: number;
};

/** Lightweight URI metadata cache for hybrid resolution (mobile / server hits). */
export type CachedStream = {
  query: string;
  uri: string;
  source: 'locker' | 'cache' | 'server' | 'mobile' | 'preview';
  resolvedAt: number;
  expiresAt: number;
};

const URI_CACHE_KEY = 'sandbox_resolution_uri_cache_v1';
const URI_CACHE_MAX = 200;

function readUriCacheRows(): CachedStream[] {
  try {
    const raw = localStorage.getItem(URI_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CachedStream[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeUriCacheRows(rows: CachedStream[]): void {
  localStorage.setItem(URI_CACHE_KEY, JSON.stringify(rows.slice(0, URI_CACHE_MAX)));
}

export function resolutionQueryFromEnvelope(
  env: Pick<MediaEnvelope, 'envelopeId' | 'sourceId' | 'title' | 'artist' | 'album'>,
): string {
  return streamCacheKey(env);
}

export function getCachedStream(query: string): CachedStream | null {
  const q = query.trim();
  if (!q) return null;
  const now = Date.now();
  const rows = readUriCacheRows();
  const hit = rows.find((r) => r.query === q && r.expiresAt > now);
  if (!hit) {
    const pruned = rows.filter((r) => r.expiresAt > now);
    if (pruned.length !== rows.length) writeUriCacheRows(pruned);
    return null;
  }
  return hit;
}

/** Drop a stale URI cache row (e.g. missing on-disk yt-dlp file). */
export function removeCachedStream(query: string): void {
  const q = query.trim();
  if (!q) return;
  const rows = readUriCacheRows().filter((r) => r.query !== q);
  writeUriCacheRows(rows);
}

export function getCachedStreamForTrack(
  env: Pick<MediaEnvelope, 'envelopeId' | 'sourceId' | 'title' | 'artist' | 'album'>,
): CachedStream | null {
  return getCachedStream(resolutionQueryFromEnvelope(env));
}

export function putCachedStream(
  entry: Pick<CachedStream, 'query' | 'uri' | 'source'> & { expiresAt?: number },
): void {
  const now = Date.now();
  const full: CachedStream = {
    query: entry.query.trim(),
    uri: entry.uri.trim(),
    source: entry.source,
    resolvedAt: now,
    expiresAt: entry.expiresAt ?? now + MOBILE_RESOLUTION_CACHE_TTL_MS,
  };
  if (!full.query || !full.uri) return;
  const rows = readUriCacheRows().filter(
    (r) => r.query !== full.query && r.expiresAt > now,
  );
  rows.unshift(full);
  writeUriCacheRows(rows);
}

export function getUriCacheStats(): { count: number; validCount: number } {
  const now = Date.now();
  const rows = readUriCacheRows();
  return {
    count: rows.length,
    validCount: rows.filter((r) => r.expiresAt > now).length,
  };
}

export function clearUriResolutionCache(): void {
  localStorage.removeItem(URI_CACHE_KEY);
}

type StreamCacheRow = Omit<StreamCacheEntry, 'audioBlob'> & { audioBlob?: Blob };

const blobUrlByKey = new Map<string, string>();
let indexKeys = new Set<string>();
const listeners = new Set<() => void>();

function notify(): void {
  listeners.forEach((fn) => fn());
}

export function subscribeStreamCache(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function streamCacheKey(
  env: Pick<MediaEnvelope, 'envelopeId' | 'sourceId' | 'title' | 'artist' | 'album'>,
): string {
  const trackId = env.sourceId?.trim() || env.envelopeId?.trim();
  if (trackId && !trackId.startsWith('acquire-')) {
    const parts = [
      trackId,
      env.title?.trim().toLowerCase(),
      env.artist?.trim().toLowerCase(),
    ];
    if (env.album?.trim()) parts.push(env.album.trim().toLowerCase());
    return parts.filter(Boolean).join('|');
  }
  const parts = [
    env.title?.trim().toLowerCase(),
    env.artist?.trim().toLowerCase(),
    env.album?.trim().toLowerCase(),
  ].filter(Boolean);
  return parts.join('|') || env.envelopeId;
}

function initDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function revokeBlobUrl(key: string): void {
  const url = blobUrlByKey.get(key);
  if (url?.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  }
  blobUrlByKey.delete(key);
}

export function formatStreamCacheMb(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0.00 MB';
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function streamCacheLimitBytes(): number {
  return loadStreamCacheLimitMb() * 1024 * 1024;
}

export function streamCacheUsagePercent(usedBytes: number): number {
  const limit = streamCacheLimitBytes();
  if (limit <= 0) return 0;
  return Math.min(100, Math.round((usedBytes / limit) * 1000) / 10);
}

async function readAllRows(): Promise<StreamCacheRow[]> {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => resolve((req.result ?? []) as StreamCacheRow[]);
    req.onerror = () => reject(req.error);
  });
}

async function readRow(id: string): Promise<StreamCacheRow | null> {
  const db = await initDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve((req.result as StreamCacheRow | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function warmStreamCacheIndex(): Promise<void> {
  const rows = await readAllRows();
  const now = Date.now();
  indexKeys = new Set(
    rows.filter((r) => r.expiresAt > now).map((r) => r.id),
  );
  notify();
}

export function isEnvelopeStreamCached(
  env: Pick<MediaEnvelope, 'envelopeId' | 'sourceId' | 'title' | 'artist' | 'album'>,
): boolean {
  if (!loadStreamCacheEnabled()) return false;
  return indexKeys.has(streamCacheKey(env));
}

export async function getStreamCacheUsage(): Promise<StreamCacheUsage> {
  const rows = await readAllRows();
  let bytes = 0;
  for (const row of rows) {
    if (row.audioBlob instanceof Blob) bytes += row.audioBlob.size;
    else if (row.sizeBytes) bytes += row.sizeBytes;
  }
  return { bytes, trackCount: rows.length };
}

async function deleteRow(id: string): Promise<void> {
  revokeBlobUrl(id);
  const db = await initDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  indexKeys.delete(id);
}

async function evictExpiredRows(): Promise<void> {
  const now = Date.now();
  const rows = await readAllRows();
  for (const row of rows) {
    if (row.expiresAt <= now) await deleteRow(row.id);
  }
}

function envelopeFromCached(
  key: string,
  row: StreamCacheRow,
  url: string,
): MediaEnvelope {
  return {
    envelopeId: `stream-cache-${key}`,
    title: row.title,
    artist: row.artist,
    album: row.album,
    url,
    durationSeconds: row.durationSeconds ?? 0,
    provider: 'stream-cache',
    transport: 'element-src',
    sourceId: key,
    mimeType: row.mimeType,
    artworkUrl: row.artworkUrl,
  };
}

/** Resolve a cached blob URL for playback (updates lastPlayedAt). */
export async function getStreamCacheEnvelope(
  env: MediaEnvelope,
  options?: { skipEviction?: boolean },
): Promise<MediaEnvelope | null> {
  if (!loadStreamCacheEnabled()) return null;

  if (!options?.skipEviction) {
    await evictExpiredRows();
  }
  const key = streamCacheKey(env);
  const row = await readRow(key);
  if (!row?.audioBlob || !(row.audioBlob instanceof Blob)) return null;
  if (row.expiresAt <= Date.now()) {
    await deleteRow(key);
    return null;
  }

  let url = blobUrlByKey.get(key);
  if (!url) {
    url = URL.createObjectURL(row.audioBlob);
    blobUrlByKey.set(key, url);
  }

  const db = await initDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const getReq = store.get(key);
    getReq.onsuccess = () => {
      const current = getReq.result as StreamCacheRow | undefined;
      if (current) store.put({ ...current, lastPlayedAt: Date.now() });
    };
    getReq.onerror = () => reject(getReq.error);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  return envelopeFromCached(key, row, url);
}

async function putStreamCacheEntry(
  entry: Omit<StreamCacheEntry, 'cachedAt' | 'lastPlayedAt' | 'expiresAt' | 'sizeBytes'> & {
    cachedAt?: number;
    lastPlayedAt?: number;
    expiresAt?: number;
    sizeBytes?: number;
  },
): Promise<void> {
  const now = Date.now();
  const sizeBytes = entry.sizeBytes ?? entry.audioBlob.size;
  const full: StreamCacheEntry = {
    ...entry,
    sizeBytes,
    cachedAt: entry.cachedAt ?? now,
    lastPlayedAt: entry.lastPlayedAt ?? now,
    expiresAt: entry.expiresAt ?? now + STREAM_CACHE_TTL_MS,
  };

  const limit = streamCacheLimitBytes();
  // A single oversized entry can never fit. Do not discard useful cached tracks
  // in pursuit of an impossible admission.
  if (!Number.isFinite(sizeBytes) || sizeBytes < 0 || sizeBytes > limit) {
    throw new Error('Stream cache entry exceeds configured limit');
  }

  // One read/write transaction: the expiry scan, projected usage, LRU deletes
  // and insertion see the same snapshot. Concurrent prefetches cannot admit
  // against one another's stale totals; a failed write rolls back the deletes.
  const db = await initDB();
  const removedIds = await new Promise<string[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const removed: string[] = [];
    tx.oncomplete = () => resolve(removed);
    tx.onerror = () => reject(tx.error ?? new Error('Stream cache write failed'));
    tx.onabort = () => reject(tx.error ?? new Error('Stream cache write aborted'));
    const request = store.getAll();
    request.onsuccess = () => {
      try {
        const rows = (request.result ?? []) as StreamCacheRow[];
        const retained: StreamCacheRow[] = [];
        const bytesFor = (row: StreamCacheRow) => row.sizeBytes ?? row.audioBlob?.size ?? 0;
        let projected = sizeBytes;
        for (const row of rows) {
          // put(full) replaces its own key; never charge or evict its old bytes.
          if (row.id === full.id) continue;
          if (row.expiresAt <= now) {
            store.delete(row.id);
            removed.push(row.id);
          } else {
            retained.push(row);
            projected += bytesFor(row);
          }
        }
        if (projected > limit) {
          retained.sort((a, b) => (a.lastPlayedAt ?? a.cachedAt) - (b.lastPlayedAt ?? b.cachedAt));
          for (const row of retained) {
            if (projected <= limit) break;
            store.delete(row.id);
            removed.push(row.id);
            projected -= bytesFor(row);
          }
        }
        store.put(full);
      } catch (err) {
        try { tx.abort(); } catch { /* already inactive */ }
        reject(err);
      }
    };
  });

  // Keep the in-memory index and existing Blob URLs intact until commit.
  for (const id of removedIds) {
    revokeBlobUrl(id);
    indexKeys.delete(id);
  }
  revokeBlobUrl(full.id);
  indexKeys.add(full.id);
  notify();
}

/** Map a playable URL to a tier34 full-download endpoint when possible. */
export function buildFullStreamDownloadUrl(url: string, backendUrl?: string): string {
  const trimmed = url.trim();
  if (!trimmed) return trimmed;
  const base = (backendUrl ?? getTier34BaseUrl()).replace(/\/$/, '');

  const lockerBlob = trimmed.match(/\/api\/locker\/blob\/([a-f0-9]{64})/i);
  if (lockerBlob) {
    const out = trimmed.startsWith('http') ? trimmed : `${base}${trimmed}`;
    return appendSandboxClientQuery(out);
  }

  const castStream = trimmed.match(/\/api\/cast\/stream\/([^/?#]+)/i);
  if (castStream && base) {
    return appendSandboxClientQuery(
      `${base}/api/stream/${encodeURIComponent(castStream[1])}/full`,
    );
  }

  const streamFull = trimmed.match(/\/api\/stream\/([^/?#]+)\/full/i);
  if (streamFull) {
    const out = trimmed.startsWith('http') ? trimmed : `${base}${trimmed}`;
    return appendSandboxClientQuery(out);
  }

  if (trimmed.includes('/api/proxy/stream') && base) {
    try {
      const parsed = new URL(trimmed, base);
      const upstream = parsed.searchParams.get('url');
      if (upstream) {
        return appendSandboxClientQuery(
          `${base}/api/stream/full?url=${encodeURIComponent(upstream)}`,
        );
      }
    } catch {
      /* ignore */
    }
  }

  if (trimmed.startsWith('/api/') && base) return appendSandboxClientQuery(`${base}${trimmed}`);
  return appendSandboxClientQuery(trimmed);
}

export function aggressiveCacheMaxBytes(): number {
  return loadAggressiveCacheMaxMb() * 1024 * 1024;
}

async function probeRemoteContentLength(url: string): Promise<number | null> {
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const res = await fetchWithTimeout(trimmed, { method: 'HEAD' }, 12_000);
    if (!res.ok) return null;
    const cl = res.headers.get('content-length');
    if (!cl) return null;
    const n = parseInt(cl, 10);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

async function fetchAudioBlobWithProgress(
  url: string,
  onProgress?: PrefetchProgressCallback,
): Promise<Blob> {
  const trimmed = url.trim();
  if (!trimmed) throw new Error('No stream URL');

  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), PREFETCH_FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(
      appendSandboxClientQuery(trimmed),
      sandboxStreamFetchInit({ signal: ctrl.signal }),
    );
    if (!res.ok) throw new Error(`Cache fetch failed (HTTP ${res.status})`);

    const totalHeader = res.headers.get('content-length');
    const total = totalHeader ? parseInt(totalHeader, 10) : 0;
    const hasTotal = Number.isFinite(total) && total > 0;

    if (!res.body) {
      const blob = await res.blob();
      onProgress?.(100, 'download');
      return blob;
    }

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      chunks.push(value);
      received += value.byteLength;
      if (hasTotal) {
        onProgress?.(Math.min(99, Math.round((received / total) * 100)), 'download');
      } else if (received > 0) {
        onProgress?.(Math.min(90, Math.round(received / 50_000)), 'download');
      }
    }

    const blob = new Blob(chunks, {
      type: res.headers.get('content-type') ?? 'application/octet-stream',
    });
    if (blob.size < 8_000) throw new Error('Stream too small to cache');
    const blobType = blob.type || res.headers.get('content-type') || '';
    if (blobType.includes('text/html')) {
      throw new Error('Received HTML instead of audio');
    }
    onProgress?.(100, 'download');
    return blob;
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Archive.org items publish a torrent, and its SHA-1 piece hashes let a download be *checked*
 * rather than trusted because the transfer returned 200. Tried first for archive URLs; any other
 * host, an item with no torrent, or a failure falls through to the ordinary fetch below.
 * Verification is an upgrade on the normal path, so it must never stop a download that would
 * otherwise have worked.
 */
async function fetchVerifiedArchiveBlob(url: string, allowsRemote: () => boolean): Promise<Blob | null> {
  try {
    const { fetchVerifiedArchiveAudio } = await import('./torrentDownload');
    if (!allowsRemote()) return null;
    const verified = await fetchVerifiedArchiveAudio(url);
    if (!verified) return null;
    return new Blob([verified.bytes as unknown as BlobPart]);
  } catch {
    return null;
  }
}

async function fetchAudioBlob(url: string, allowsRemote: () => boolean): Promise<Blob> {
  if (!allowsRemote()) throw new Error('Remote cache admission expired');
  const verified = await fetchVerifiedArchiveBlob(url, allowsRemote);
  if (verified) return verified;
  if (!allowsRemote()) throw new Error('Remote cache admission expired');
  return fetchAudioBlobWithProgress(url);
}

function shouldCacheEnvelope(env: MediaEnvelope): boolean {
  if (!loadStreamCacheEnabled()) return false;
  if (
    env.provider === 'local-vault' ||
    env.provider === 'stream-cache' ||
    env.provider === 'indexeddb' ||
    env.provider === 'blob'
  ) {
    return false;
  }
  const url = env.url?.trim();
  if (!url || isCatalogPreviewUrl(url)) return false;
  if (
    env.provider === 'proxy' ||
    env.provider === 'stream-proxy' ||
    env.provider === 'debrid' ||
    env.transport === 'proxy' ||
    env.transport === 'stream-proxy' ||
    env.transport === 'debrid'
  ) {
    return true;
  }
  return !isCatalogPreviewUrl(url);
}

function isAlreadyLocalEnvelope(env: MediaEnvelope): boolean {
  return (
    env.provider === 'local-vault' ||
    env.provider === 'stream-cache' ||
    env.provider === 'indexeddb' ||
    env.provider === 'blob'
  );
}

async function prefetchTrackIntoStreamCacheCore(
  env: MediaEnvelope,
  options?: {
    onProgress?: PrefetchProgressCallback;
    candidates?: import('./sandboxLayer1').CandidateSource[];
    requireAggressiveFlag?: boolean;
    requireUnmetered?: boolean;
  },
): Promise<AggressivePrefetchResult> {
  if (options?.requireAggressiveFlag && !loadAggressiveOfflineCacheEnabled()) {
    return { ok: false, reason: 'disabled' };
  }
  if (!loadStreamCacheEnabled()) {
    return { ok: false, reason: 'disabled' };
  }
  if (isAlreadyLocalEnvelope(env)) {
    return { ok: false, reason: 'local' };
  }

  const key = streamCacheKey(env);
  const cached = await getStreamCacheEnvelope(env);
  if (cached?.url?.trim()) {
    return { ok: true, envelope: cached, fromCache: true };
  }
  // Re-evaluate admission after each async boundary, not just when queued.
  const allowsRemote = (): boolean => {
    const network = getNetworkPlayPolicy();
    if (!loadStreamCacheEnabled() || network === 'offline') return false;
    if (options?.requireAggressiveFlag) return loadAggressiveOfflineCacheEnabled();
    if (options?.requireUnmetered) return network === 'unmetered';
    return network === 'unmetered' || network === 'metered';
  };
  if (!allowsRemote()) return { ok: false, reason: 'disabled' };

  let resolved = env;
  const rawUrl = env.url?.trim() ?? '';
  if (!rawUrl || isCatalogPreviewUrl(rawUrl)) {
    const { executeTrack } = await import('./playbackPipeline');
    if (!allowsRemote()) return { ok: false, reason: 'disabled' };
    resolved = await executeTrack(env, options?.candidates);
  }

  if (!resolved.url?.trim()) {
    return { ok: false, reason: 'no_url' };
  }
  if (!shouldCacheEnvelope(resolved)) {
    return { ok: false, reason: 'local' };
  }

  const fullUrl = buildFullStreamDownloadUrl(resolved.url);
  const maxBytes = aggressiveCacheMaxBytes();

  options?.onProgress?.(0, 'probe');
  if (!allowsRemote()) return { ok: false, reason: 'disabled' };
  const contentLength = await probeRemoteContentLength(fullUrl);
  if (!allowsRemote()) return { ok: false, reason: 'disabled' };
  if (contentLength != null && contentLength > maxBytes) {
    return { ok: false, reason: 'too_large' };
  }

  try {
    const blob = await fetchAudioBlobWithProgress(fullUrl, options?.onProgress);
    if (blob.size > maxBytes) {
      return { ok: false, reason: 'too_large' };
    }

    await putStreamCacheEntry({
      id: key,
      title: resolved.title,
      artist: resolved.artist,
      album: resolved.album,
      audioBlob: blob,
      sourceTier: resolved.provider,
      mimeType: blob.type || resolved.mimeType,
      durationSeconds: resolved.durationSeconds,
      artworkUrl: resolved.artworkUrl,
    });

    const cachedEnvelope = await getStreamCacheEnvelope(resolved);
    if (cachedEnvelope?.url?.trim()) {
      return { ok: true, envelope: cachedEnvelope, fromCache: false };
    }
    return { ok: false, reason: 'fetch_failed' };
  } catch (err) {
    console.warn('[streamCache] prefetch failed:', err);
    return { ok: false, reason: 'fetch_failed' };
  }
}

/**
 * Download the entire track into IndexedDB before playback when aggressive cache is on.
 * Returns a blob-URL envelope or null to fall back to progressive streaming.
 */
export async function prefetchFullTrack(
  env: MediaEnvelope,
  options?: {
    onProgress?: PrefetchProgressCallback;
    candidates?: import('./sandboxLayer1').CandidateSource[];
  },
): Promise<AggressivePrefetchResult> {
  return prefetchTrackIntoStreamCacheCore(env, { ...options, requireAggressiveFlag: true });
}

/**
 * Silent background prefetch into stream cache (next-track / Wi‑Fi queue warm-up).
 * Does not require aggressive offline cache — respects size cap and TTL.
 */
export async function silentPrefetchTrackIntoStreamCache(
  env: MediaEnvelope,
  candidates?: import('./sandboxLayer1').CandidateSource[],
  options?: { requireUnmetered?: boolean },
): Promise<AggressivePrefetchResult> {
  return prefetchTrackIntoStreamCacheCore(env, { candidates, requireAggressiveFlag: false, requireUnmetered: options?.requireUnmetered });
}

/** Prefetch + progress toast; falls back to progressive URL on failure. */
export async function applyAggressivePrefetchIfEnabled(
  env: MediaEnvelope,
  candidates?: import('./sandboxLayer1').CandidateSource[],
  notify?: (detail: import('./prefetchProgressNotify').PrefetchProgressToastDetail) => void,
  dismiss?: (prefetchId: string) => void,
): Promise<MediaEnvelope> {
  if (!loadAggressiveOfflineCacheEnabled()) return env;

  const prefetchId = streamCacheKey(env);
  const baseDetail = {
    prefetchId,
    label: env.title,
    artist: env.artist,
    progress: 0,
    status: 'prefetching' as const,
    done: false,
  };

  notify?.(baseDetail);

  const result = await prefetchFullTrack(env, {
    candidates,
    onProgress: (progress) => {
      notify?.({ ...baseDetail, progress, status: 'prefetching', done: false });
    },
  });

  if (result.ok === true) {
    dismiss?.(prefetchId);
    return result.envelope;
  }

  if (result.ok === false) {
    if (result.reason === 'too_large' || result.reason === 'fetch_failed') {
      notify?.({
        ...baseDetail,
        progress: 0,
        status: 'fallback',
        done: true,
        error:
          result.reason === 'too_large'
            ? 'File exceeds prefetch size cap — streaming instead'
            : 'Prefetch failed — streaming instead',
      });
      window.setTimeout(() => dismiss?.(prefetchId), 4000);
    } else {
      dismiss?.(prefetchId);
    }
  }

  return env;
}

/** Background auto-cache after successful full-stream playback. */
export function storeStreamCacheAfterPlay(env: MediaEnvelope): void {
  if (loadAggressiveOfflineCacheEnabled()) return;
  // A conservative automatic aggressive setting must not fall through to an unknown-link re-fetch.
  const network = getNetworkPlayPolicy();
  if (network === 'offline' || network === 'unknown') return;
  if (!shouldCacheEnvelope(env)) return;
  const key = streamCacheKey(env);
  if (indexKeys.has(key)) return;

  void (async () => {
    try {
      if (await readRow(key)) return;
      const currentNetwork = getNetworkPlayPolicy();
      if (currentNetwork === 'offline' || currentNetwork === 'unknown') return;
      const allowsRemote = () => {
        const state = getNetworkPlayPolicy();
        return loadStreamCacheEnabled() && !loadAggressiveOfflineCacheEnabled() && (state === 'metered' || state === 'unmetered');
      };
      if (!allowsRemote()) return;
      const blob = await fetchAudioBlob(env.url, allowsRemote);
      await putStreamCacheEntry({
        id: key,
        title: env.title,
        artist: env.artist,
        album: env.album,
        audioBlob: blob,
        sourceTier: env.provider,
        mimeType: blob.type || env.mimeType,
        durationSeconds: env.durationSeconds,
        artworkUrl: env.artworkUrl,
      });
    } catch (err) {
      console.warn('[streamCache] auto-cache failed:', err);
    }
  })();
}

/** Manual "Cache for offline" — fetch and store without Locker metadata. */
export async function cacheEnvelopeForOffline(
  env: MediaEnvelope,
  candidates?: import('./sandboxLayer1').CandidateSource[],
): Promise<void> {
  if (!loadStreamCacheEnabled()) {
    throw new Error('Stream cache is disabled in Settings');
  }

  const key = streamCacheKey(env);
  if (indexKeys.has(key) || (await readRow(key))) return;

  const allowsRemote = () => loadStreamCacheEnabled() && getNetworkPlayPolicy() !== 'offline';
  if (!allowsRemote()) throw new Error('Stream cache unavailable while offline or disabled');
  const { executeTrack } = await import('./playbackPipeline');
  if (!allowsRemote()) throw new Error('Stream cache unavailable while offline or disabled');
  const resolved = await executeTrack(env, candidates);
  if (!shouldCacheEnvelope(resolved)) {
    throw new Error('No full-length stream available to cache');
  }

  if (!allowsRemote()) throw new Error('Stream cache unavailable while offline or disabled');
  const blob = await fetchAudioBlob(resolved.url, allowsRemote);
  await putStreamCacheEntry({
    id: key,
    title: resolved.title,
    artist: resolved.artist,
    album: resolved.album,
    audioBlob: blob,
    sourceTier: resolved.provider,
    mimeType: blob.type || resolved.mimeType,
    durationSeconds: resolved.durationSeconds,
    artworkUrl: resolved.artworkUrl,
  });
}

export async function removeEnvelopeFromStreamCache(
  env: Pick<MediaEnvelope, 'envelopeId' | 'sourceId' | 'title' | 'artist' | 'album'>,
): Promise<boolean> {
  const key = streamCacheKey(env);
  const row = await readRow(key);
  if (!row) return false;
  await deleteRow(key);
  notify();
  return true;
}

export async function clearStreamCache(): Promise<void> {
  for (const key of [...blobUrlByKey.keys()]) revokeBlobUrl(key);
  const db = await initDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  indexKeys = new Set();
  notify();
}
