import type { MediaEnvelope } from './sandboxLayer1';
import { isCapacitorNative } from './platformEnv';
import { Capacitor } from '@capacitor/core';
import { NativeExoPlayback } from './androidNativePlayback';
import { podcastPlaybackUrl, unwrapPodcastEnclosureUrl } from './podcastRss';
import { getStreamCacheEnvelope } from './streamCache';
import { getTier34BaseUrl, getTier34LanBaseUrl, isTier34ReachableCached } from './tier34/client';

/** Extract the original enclosure URL from a Sandbox proxy wrapper. */
export function unwrapPodcastProxyUrl(url: string): string {
  return unwrapPodcastEnclosureUrl(url);
}

export class PodcastPlaybackError extends Error {
  constructor(
    message: string,
    readonly code: 'missing-url' | 'invalid-url' | 'youtube-offline' = 'invalid-url',
  ) {
    super(message);
    this.name = 'PodcastPlaybackError';
  }
}

/** True when an envelope has a resolvable podcast stream (direct HTTPS, blob, or cache). */
export function hasPlayablePodcastStreamUrl(env: MediaEnvelope): boolean {
  const raw = env.url?.trim() ?? '';
  if (!raw) return false;
  if (raw.startsWith('blob:')) return true;
  if (raw.includes('/api/locker/blob/')) {
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
      const validated = checkedPodcastUrl(raw, origin);
      return /^https?:\/\//i.test(validated);
    } catch { return false; }
  }
  const enclosure = unwrapPodcastEnclosureUrl(raw);
  return /^https?:\/\//i.test(enclosure);
}

/** Pick a stream URL that plays on-device without a dead Sandbox Server proxy. */
export function resolvePlayablePodcastStreamUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return trimmed;

  const isProxy =
    trimmed.includes('/api/proxy/stream') || trimmed.includes('/api/podcast-audio-proxy');
  const enclosure = isProxy ? unwrapPodcastProxyUrl(trimmed) : trimmed;

  if (isProxy && !isTier34ReachableCached() && /^https?:\/\//i.test(enclosure)) {
    return enclosure;
  }

  try {
    return podcastPlaybackUrl(enclosure);
  } catch (err) {
    if (/^https?:\/\//i.test(enclosure)) return enclosure;
    throw err;
  }
}

/**
 * CORS-safe stream URL for podcast Web Audio (Smart Speed / Voice Boost).
 * Direct HTTPS enclosures are silent through createMediaElementSource without CORS headers.
 */
export async function resolvePodcastWebAudioStreamUrl(rawUrl: string): Promise<string> {
  const trimmed = rawUrl.trim();
  if (!trimmed) return trimmed;

  const enclosure = unwrapPodcastProxyUrl(trimmed);
  if (trimmed.startsWith('blob:')) return trimmed;

  const tier34 = getTier34BaseUrl()?.replace(/\/$/, '') ?? '';
  if (tier34 && isTier34ReachableCached()) {
    return `${tier34}/api/proxy/stream?url=${encodeURIComponent(enclosure)}`;
  }

  if (isCapacitorNative() && Capacitor.getPlatform() === 'android') {
    try {
      const { url } = await NativeExoPlayback.localStreamProxyUrl({ url: enclosure });
      if (url?.startsWith('http')) return url;
    } catch (err) {
      console.warn('[podcastPlayback] Android local stream proxy failed:', err);
    }
  }

  if (typeof window !== 'undefined' && !isCapacitorNative()) {
    return `${window.location.origin}/api/podcast-audio-proxy?url=${encodeURIComponent(enclosure)}`;
  }

  if (/^https?:\/\//i.test(enclosure)) return enclosure;
  return enclosure;
}

const PODCAST_PROXY_PATHS = new Set(['/api/podcast-audio-proxy', '/api/proxy/stream', '/audio-proxy']);

function invalidPodcastStream(): never {
  throw new PodcastPlaybackError('Podcast playback requires a valid HTTP(S) enclosure or local cached audio', 'invalid-url');
}

function parsePodcastHttpUrl(raw: string): URL {
  if (!/^https?:\/\//i.test(raw)) return invalidPodcastStream();
  let parsed: URL;
  try { parsed = new URL(raw); } catch { return invalidPodcastStream(); }
  if (!parsed.hostname || parsed.username || parsed.password || !['http:', 'https:'].includes(parsed.protocol)) {
    return invalidPodcastStream();
  }
  return parsed;
}

const LOCKER_BLOB_PATH = /^\/api\/locker\/blob\/[a-f0-9]{64}$/i;

function trustedConfiguredOrigin(raw: string | undefined): string | undefined {
  try { return raw?.trim() ? parsePodcastHttpUrl(raw.trim()).origin : undefined; }
  catch { return undefined; }
}

/** Validate exact proxy/mirror paths, never arbitrary relative URLs or untrusted redirects. */
function checkedPodcastUrl(raw: string, pageOrigin: string | undefined): string {
  if (raw.startsWith('blob:')) return raw;
  const relative = raw.startsWith('/');
  if (relative && raw.startsWith('//')) return invalidPodcastStream();
  const configuredOrigin = trustedConfiguredOrigin(getTier34BaseUrl());
  const lanOrigin = trustedConfiguredOrigin(getTier34LanBaseUrl());
  const trustedOrigins = new Set([pageOrigin, configuredOrigin, lanOrigin].filter(Boolean));
  // A legacy mirrored episode can contain only a relative SHA-256 locker blob path.
  // The backend emits this exact route; resolve it on the configured LAN/server,
  // not on an arbitrary host or on a non-HTTP Capacitor page origin.
  const relativeMirror = relative && raw.startsWith('/api/locker/blob/');
  const relativeBase = relativeMirror ? lanOrigin || configuredOrigin || pageOrigin : pageOrigin;
  if (relative && !relativeBase) return invalidPodcastStream();
  const nativeLocalProxy = isCapacitorNative() && pageOrigin &&
    !/^https?:\/\//i.test(pageOrigin) &&
    !relativeMirror && (relative || raw.startsWith(pageOrigin + '/'));
  let parsed: URL;
  try {
    parsed = nativeLocalProxy
      ? new URL(relative ? pageOrigin + raw : raw)
      : parsePodcastHttpUrl(relative ? new URL(raw, relativeBase).href : raw);
  } catch { return invalidPodcastStream(); }
  const knownProxy = PODCAST_PROXY_PATHS.has(parsed.pathname);
  const resemblesProxy = [...PODCAST_PROXY_PATHS].some((prefix) => parsed.pathname.includes(prefix));
  const knownMirror = LOCKER_BLOB_PATH.test(parsed.pathname);
  const resemblesMirror = parsed.pathname.includes('/api/locker/blob/');
  if (resemblesMirror) {
    if (!knownMirror || nativeLocalProxy || !trustedOrigins.has(parsed.origin)) return invalidPodcastStream();
    return relative ? parsed.href : raw;
  }
  if ((relative || resemblesProxy || nativeLocalProxy) && !knownProxy) return invalidPodcastStream();
  if (knownProxy) {
    if (!nativeLocalProxy && !trustedOrigins.has(parsed.origin)) return invalidPodcastStream();
    const targets = parsed.searchParams.getAll('url');
    if (targets.length !== 1) return invalidPodcastStream();
    const target = parsePodcastHttpUrl(targets[0]);
    if ([...PODCAST_PROXY_PATHS].some((prefix) => target.pathname.includes(prefix))) return invalidPodcastStream();
  }
  // Preserve the actual native local proxy wrapper until the existing native
  // resolver unwraps it to the validated HTTP(S) enclosure.
  return relative && !nativeLocalProxy ? parsed.href : raw;
}

export function ensureAbsolutePodcastStreamUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return trimmed;
  const pageOrigin = typeof window !== 'undefined' ? window.location.origin : undefined;
  const validated = checkedPodcastUrl(trimmed, pageOrigin);
  // Preserve the native /audio-proxy unwrap and offline direct fallback.
  const input = trimmed.startsWith('/audio-proxy') ? trimmed : validated;
  const resolved = resolvePlayablePodcastStreamUrl(input);
  // Web resolution can itself return a fresh relative same-origin proxy. Validate and
  // absolutize the RESULT, not merely the input, before the player validates/attaches it.
  return checkedPodcastUrl(resolved, pageOrigin);
}

/** Prefer offline cache; ensure ExoPlayer gets an absolute stream URL on mobile. */
export async function resolvePodcastEnvelopeForPlayback(
  env: MediaEnvelope,
  options?: { skipCacheEviction?: boolean },
): Promise<MediaEnvelope> {
  const cached = await getStreamCacheEnvelope(env, {
    skipEviction: options?.skipCacheEviction,
  });
  if (cached?.url?.trim()) {
    const cachedUrl = ensureAbsolutePodcastStreamUrl(cached.url);
    return {
      ...env,
      ...cached,
      url: cachedUrl,
      envelopeId: env.envelopeId,
      title: env.title,
      artist: env.artist,
      album: env.album ?? env.artist,
      artworkUrl: env.artworkUrl ?? cached.artworkUrl,
    };
  }

  const url = env.url?.trim();
  if (!url) {
    throw new PodcastPlaybackError(
      'No audio URL for this episode — refresh the podcast feed and try again',
      'missing-url',
    );
  }
  let absolute: string;
  try {
    absolute = ensureAbsolutePodcastStreamUrl(url);
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : 'Could not resolve podcast stream URL';
    throw new PodcastPlaybackError(
      msg.includes('Sandbox Server')
        ? `${msg} — or refresh the feed while online`
        : `${msg} — refresh the podcast feed and try again`,
      'invalid-url',
    );
  }
  if (!absolute.startsWith('http') && !absolute.startsWith('blob:')) {
    throw new PodcastPlaybackError(
      'Podcast playback needs a direct stream URL or Sandbox Server — refresh the feed or check Settings → Addons',
      'invalid-url',
    );
  }
  if (
    isCapacitorNative() &&
    (absolute.includes('localhost') || absolute.includes('127.0.0.1')) &&
    absolute.includes('/api/')
  ) {
    const direct = unwrapPodcastEnclosureUrl(absolute);
    if (/^https?:\/\//i.test(direct) && !direct.includes('localhost')) {
      absolute = direct;
    } else {
      throw new PodcastPlaybackError(
        'Stored episode URL is invalid on this device — refresh the podcast feed',
        'invalid-url',
      );
    }
  }
  return { ...env, url: absolute };
}
