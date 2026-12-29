/**
 * Taste profile — derived listening affinity aggregates (local-only).
 */

import { normalizeIdentityKey } from './collectionIntelligence';
import { meaningfulListenScore } from './listeningAnalytics';
import { getFollowedArtists, FOLLOWED_ARTISTS_CHANGE_EVENT } from './followedArtists';
import {
  getAllPlayEvents,
  PLAY_HISTORY_CHANGE_EVENT,
  type PlayEvent,
} from './playHistory';
import { prefsGetItem, prefsReadItemChecked, prefsSetItem } from './prefsStorage';
import type { MediaEnvelope } from './sandboxLayer1';

const TASTE_PROFILE_KEY = 'sandbox_taste_profile_v1';
const PLAYLISTS_STORAGE_KEY = 'sandbox_layer4_playlists';

export const TASTE_PROFILE_SCHEMA_VERSION = 1;

export type TasteFeedbackKind = 'like' | 'dislike';

type OnboardingSeedApplication = { profileId: string; genreKeys: string[]; artistKeys: string[] };

export type TasteProfileV1 = {
  schemaVersion: 1;
  trackAffinity: Record<string, number>;
  artistAffinity: Record<string, number>;
  albumAffinity: Record<string, number>;
  genreAffinity: Record<string, number>;
  explicitFeedback: Record<string, TasteFeedbackKind>;
  /** Retry ledger: contributions to the existing global aggregate, not profile isolation. */
  onboardingSeedApplications?: OnboardingSeedApplication[];
  updatedAt: number;
};

const FOLLOWED_ARTIST_BOOST = 3;
const PLAYLIST_TRACK_BOOST = 2;
const SKIP_PENALTY = -1.5;
const EARLY_SKIP_EXTRA_PENALTY = -1;
const EARLY_SKIP_PCT = 15;
/** A play from the downloaded vault counts for more than a passing online stream. */
const DOWNLOAD_LISTEN_MULTIPLIER = 1.4;
/** Full album-affinity credit when the track was played inside its album. */
const ALBUM_CONTEXT_MULTIPLIER = 1.25;
/** A single-tap play barely implies you like the whole album. */
const SINGLE_CONTEXT_ALBUM_MULTIPLIER = 0.4;
export const EXPLICIT_LIKE_BOOST = 5;
export const EXPLICIT_DISLIKE_PENALTY = -5;

let cachedProfile: TasteProfileV1 | null = null;
let listenersInitialized = false;
let rebuildTimer: ReturnType<typeof setTimeout> | null = null;
const REBUILD_DEBOUNCE_MS = 400;

function emptyProfile(): TasteProfileV1 {
  return {
    schemaVersion: 1,
    trackAffinity: {},
    artistAffinity: {},
    albumAffinity: {},
    genreAffinity: {},
    explicitFeedback: {},
    updatedAt: Date.now(),
  };
}

export function artistAffinityKey(artist: string): string {
  return normalizeIdentityKey(artist?.trim() || 'unknown artist');
}

/** Artist with no meaningful play-history affinity — discovery "new" slot. */
export function isNewArtistTrack(env: MediaEnvelope, profile: TasteProfileV1): boolean {
  const artistKey = artistAffinityKey(env.artist ?? '');
  const artistAff = profile.artistAffinity[artistKey] ?? 0;
  const trackAff = profile.trackAffinity[env.envelopeId?.trim() ?? ''] ?? 0;
  return artistAff <= 0 && trackAff <= 0;
}

export function albumAffinityKey(artist: string, album?: string): string {
  const ar = normalizeIdentityKey(artist?.trim() || 'unknown artist');
  const alb = normalizeIdentityKey(album?.trim() || 'unknown album');
  return `${ar}::${alb}`;
}

function readOnboardingSeedApplications(value: unknown): OnboardingSeedApplication[] {
  if (!Array.isArray(value)) return [];
  const applications: OnboardingSeedApplication[] = [];
  for (const item of value) {
    if (!item || typeof item.profileId !== 'string' || !item.profileId ||
        !Array.isArray(item.genreKeys) || !Array.isArray(item.artistKeys) ||
        !item.genreKeys.every((key: unknown) => typeof key === 'string' && key.length > 0) ||
        !item.artistKeys.every((key: unknown) => typeof key === 'string' && key.length > 0) ||
        applications.some((previous) => previous.profileId === item.profileId)) continue;
    applications.push({ profileId: item.profileId, genreKeys: [...new Set<string>(item.genreKeys)].sort(), artistKeys: [...new Set<string>(item.artistKeys)].sort() });
  }
  return applications;
}

function readProfile(raw: string | null = prefsGetItem(TASTE_PROFILE_KEY)): TasteProfileV1 {
  if (!raw) return emptyProfile();
  try {
    const parsed = JSON.parse(raw) as Partial<TasteProfileV1>;
    if (!parsed || parsed.schemaVersion !== 1) return emptyProfile();
    const onboardingSeedApplications = readOnboardingSeedApplications(parsed.onboardingSeedApplications);
    return {
      schemaVersion: 1,
      trackAffinity: parsed.trackAffinity ?? {},
      artistAffinity: parsed.artistAffinity ?? {},
      albumAffinity: parsed.albumAffinity ?? {},
      genreAffinity: parsed.genreAffinity ?? {},
      explicitFeedback: parsed.explicitFeedback ?? {},
      ...(onboardingSeedApplications.length ? { onboardingSeedApplications } : {}),
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    };
  } catch {
    return emptyProfile();
  }
}

function readProfileForMutation(): TasteProfileV1 | null {
  const checked = prefsReadItemChecked(TASTE_PROFILE_KEY);
  if (!checked.ok) return null;
  if (checked.value !== null) {
    try {
      const stored = JSON.parse(checked.value);
      if (!stored || stored.schemaVersion !== 1) return null;
      // Corrupt retry evidence must not cause the same boost to be applied again.
      if (Object.hasOwn(stored, 'onboardingSeedApplications') &&
          (!Array.isArray(stored.onboardingSeedApplications) ||
           readOnboardingSeedApplications(stored.onboardingSeedApplications).length !== stored.onboardingSeedApplications.length)) return null;
    } catch {
      return null;
    }
  }
  return readProfile(checked.value);
}

function writeProfile(profile: TasteProfileV1): void {
  cachedProfile = profile;
  prefsSetItem(TASTE_PROFILE_KEY, JSON.stringify(profile));
}

function addToMap(map: Record<string, number>, key: string, delta: number): void {
  if (!key) return;
  map[key] = (map[key] ?? 0) + delta;
}

type PlaylistRow = {
  type?: string;
  rules?: unknown;
  builtInId?: string;
  tracks?: { envelopeId?: string; artist?: string; album?: string; genre?: string }[];
};

function collectManualPlaylistEnvelopeIds(): Set<string> {
  const ids = new Set<string>();
  const raw = prefsGetItem(PLAYLISTS_STORAGE_KEY);
  if (!raw) return ids;
  try {
    const parsed = JSON.parse(raw) as PlaylistRow[];
    if (!Array.isArray(parsed)) return ids;
    for (const pl of parsed) {
      if (pl.type === 'smart' || pl.rules || pl.builtInId) continue;
      for (const track of pl.tracks ?? []) {
        const id = track.envelopeId?.trim();
        if (id) ids.add(id);
      }
    }
  } catch {
    /* ignore */
  }
  return ids;
}

function skipPenaltyWeight(event: PlayEvent): number {
  if (!event.skipped) return 0;
  let penalty = SKIP_PENALTY;
  if (event.completedPct < EARLY_SKIP_PCT) {
    penalty += EARLY_SKIP_EXTRA_PENALTY;
  }
  return penalty;
}

function createEnvelopeMetadataResolver(events: PlayEvent[]): (envelopeId: string) => { artist?: string; album?: string; genre?: string } {
  type Metadata = { artist?: string; album?: string; genre?: string };
  const history = new Map<string, Metadata>();
  for (const event of events) {
    if (!history.has(event.envelopeId)) {
      history.set(event.envelopeId, { artist: event.artist, album: event.album });
    }
  }
  let playlists: Map<string, Metadata> | undefined;
  return (envelopeId) => {
    const event = history.get(envelopeId);
    if (event) return event;
    if (!playlists) {
      playlists = new Map<string, Metadata>();
      const raw = prefsGetItem(PLAYLISTS_STORAGE_KEY);
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as PlaylistRow[];
          if (Array.isArray(parsed)) {
            for (const pl of parsed) {
              if (pl.tracks == null) continue;
              if (!Array.isArray(pl.tracks)) break;
              for (const track of pl.tracks) {
                const id = track.envelopeId;
                if (typeof id === 'string' && !playlists.has(id)) {
                  playlists.set(id, { artist: track.artist, album: track.album, genre: track.genre });
                }
              }
            }
          }
        } catch {
          /* preserve metadata resolved before malformed rows */
        }
      }
    }
    return playlists.get(envelopeId) ?? {};
  };
}

function applyExplicitFeedback(
  explicitFeedback: Record<string, TasteFeedbackKind>,
  trackAffinity: Record<string, number>,
  artistAffinity: Record<string, number>,
  albumAffinity: Record<string, number>,
  events: PlayEvent[],
): void {
  const feedbackEntries = Object.entries(explicitFeedback);
  if (feedbackEntries.length === 0) return;
  const resolveEnvelopeMetadata = createEnvelopeMetadataResolver(events);
  for (const [envelopeId, kind] of feedbackEntries) {
    const boost = kind === 'like' ? EXPLICIT_LIKE_BOOST : EXPLICIT_DISLIKE_PENALTY;
    addToMap(trackAffinity, envelopeId, boost);
    const meta = resolveEnvelopeMetadata(envelopeId);
    if (meta.artist) {
      addToMap(artistAffinity, artistAffinityKey(meta.artist), boost);
    }
    if (meta.artist || meta.album) {
      addToMap(albumAffinity, albumAffinityKey(meta.artist ?? '', meta.album), boost);
    }
  }
}

export function rebuildTasteProfile(): TasteProfileV1 {
  const trackAffinity: Record<string, number> = {};
  const artistAffinity: Record<string, number> = {};
  const albumAffinity: Record<string, number> = {};
  const genreAffinity: Record<string, number> = {};

  const current = readProfileForMutation();
  if (!current) return cachedProfile ?? emptyProfile();
  const explicitFeedback = { ...current.explicitFeedback };
  const events = getAllPlayEvents();

  for (const event of events) {
    const trackId = event.envelopeId?.trim();
    if (!trackId) continue;
    const aKey = artistAffinityKey(event.artist);
    const albKey = albumAffinityKey(event.artist, event.album);

    if (event.skipped) {
      const penalty = skipPenaltyWeight(event);
      addToMap(trackAffinity, trackId, penalty);
      addToMap(artistAffinity, aKey, penalty);
    } else {
      // Base weight from how much of the track was listened to.
      let weight = meaningfulListenScore(event);
      // Playing a track you deliberately downloaded is a stronger preference signal than a
      // one-off online stream — nudge downloaded plays up.
      if (event.source === 'download' || event.source === 'locker') {
        weight *= DOWNLOAD_LISTEN_MULTIPLIER;
      }
      addToMap(trackAffinity, trackId, weight);
      addToMap(artistAffinity, aKey, weight);
      // Listening to a track as part of its album is album-affinity evidence; a single-tap play
      // is track/artist evidence but says little about the whole album, so weight album lower.
      const albumWeight =
        event.context === 'album'
          ? weight * ALBUM_CONTEXT_MULTIPLIER
          : event.context === 'single'
            ? weight * SINGLE_CONTEXT_ALBUM_MULTIPLIER
            : weight;
      addToMap(albumAffinity, albKey, albumWeight);
    }
  }

  for (const followed of getFollowedArtists()) {
    addToMap(artistAffinity, artistAffinityKey(followed.name), FOLLOWED_ARTIST_BOOST);
  }

  for (const envelopeId of collectManualPlaylistEnvelopeIds()) {
    addToMap(trackAffinity, envelopeId, PLAYLIST_TRACK_BOOST);
  }

  applyExplicitFeedback(
    explicitFeedback,
    trackAffinity,
    artistAffinity,
    albumAffinity,
    events,
  );

  // Rebuild from listening evidence, then add each recorded onboarding contribution exactly once.
  const onboardingSeedApplications = current.onboardingSeedApplications ?? [];
  for (const application of onboardingSeedApplications) {
    applySeedContribution(genreAffinity, artistAffinity, application, 1);
  }
  const profile: TasteProfileV1 = {
    schemaVersion: 1,
    trackAffinity,
    artistAffinity,
    albumAffinity,
    genreAffinity,
    explicitFeedback,
    ...(onboardingSeedApplications.length ? { onboardingSeedApplications } : {}),
    updatedAt: Date.now(),
  };
  writeProfile(profile);
  return profile;
}

function scheduleRebuild(): void {
  if (rebuildTimer) clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(() => {
    rebuildTimer = null;
    rebuildTasteProfile();
  }, REBUILD_DEBOUNCE_MS);
}

function initTasteProfileListeners(): void {
  if (listenersInitialized || typeof window === 'undefined') return;
  listenersInitialized = true;
  window.addEventListener(PLAY_HISTORY_CHANGE_EVENT, scheduleRebuild);
  window.addEventListener(FOLLOWED_ARTISTS_CHANGE_EVENT, scheduleRebuild);
  window.addEventListener('sandbox-playlists-change', scheduleRebuild);
}

export function initTasteProfile(): void {
  initTasteProfileListeners();
  cachedProfile = readProfile();
  if (typeof window === 'undefined') {
    rebuildTasteProfile();
    return;
  }
  const deferRebuild = () => {
    try {
      rebuildTasteProfile();
    } catch (err) {
      console.warn('[Sandbox] taste profile rebuild failed:', err);
    }
  };
  if (typeof requestIdleCallback === 'function') {
    requestIdleCallback(deferRebuild, { timeout: 8000 });
  } else {
    window.setTimeout(deferRebuild, 250);
  }
}

const ONBOARDING_GENRE_BOOST = 4;
const ONBOARDING_ARTIST_BOOST = 3;

function applySeedContribution(genreAffinity: Record<string, number>, artistAffinity: Record<string, number>, application: OnboardingSeedApplication, direction: 1 | -1): void {
  for (const key of application.genreKeys) addToMap(genreAffinity, key, direction * ONBOARDING_GENRE_BOOST);
  for (const key of application.artistKeys) addToMap(artistAffinity, key, direction * ONBOARDING_ARTIST_BOOST);
}

/** Seed the global affinity aggregate once per profile, atomically with its retry ledger. */
export function applyOnboardingTasteSeeds(seeds: {
  genres: string[];
  artistsFreeText?: string;
}, profileId = 'legacy-onboarding'): boolean {
  if (!profileId) return false;
  const profile = readProfileForMutation();
  if (!profile) return false;
  const applications = profile.onboardingSeedApplications ?? [];
  const previous = applications.find((application) => application.profileId === profileId);
  const application: OnboardingSeedApplication = {
    profileId,
    genreKeys: [...new Set(seeds.genres.map((genre) => normalizeIdentityKey(genre.trim())).filter(Boolean))].sort(),
    artistKeys: [...new Set((seeds.artistsFreeText ?? '').split(/[,;]+/).map((artist) => artist.trim()).filter(Boolean).map(artistAffinityKey))].sort(),
  };
  if (previous && JSON.stringify(previous) === JSON.stringify(application)) {
    cachedProfile = profile;
    return true;
  }
  if (!previous && application.genreKeys.length === 0 && application.artistKeys.length === 0) return true;
  if (previous) applySeedContribution(profile.genreAffinity, profile.artistAffinity, previous, -1);
  applySeedContribution(profile.genreAffinity, profile.artistAffinity, application, 1);
  profile.onboardingSeedApplications = [...applications.filter((item) => item.profileId !== profileId), application];
  profile.updatedAt = Date.now();
  const value = JSON.stringify(profile);
  // Never publish a cache-only boost; the marker and aggregate share this one write.
  if (!prefsSetItem(TASTE_PROFILE_KEY, value) || prefsGetItem(TASTE_PROFILE_KEY) !== value) return false;
  cachedProfile = profile;
  return true;
}

function ensureLoaded(): TasteProfileV1 {
  initTasteProfileListeners();
  if (!cachedProfile) {
    cachedProfile = readProfile();
  }
  return cachedProfile;
}

export function getTasteProfile(): TasteProfileV1 {
  return ensureLoaded();
}

export function getTrackAffinity(envelopeId: string): number {
  const id = envelopeId?.trim();
  if (!id) return 0;
  return getTasteProfile().trackAffinity[id] ?? 0;
}

export function getArtistAffinity(artist: string): number {
  return getTasteProfile().artistAffinity[artistAffinityKey(artist)] ?? 0;
}

export function getExplicitFeedback(envelopeId: string): TasteFeedbackKind | null {
  const id = envelopeId?.trim();
  if (!id) return null;
  return getTasteProfile().explicitFeedback[id] ?? null;
}

export function setExplicitFeedbackMap(
  explicitFeedback: Record<string, TasteFeedbackKind>,
): TasteProfileV1 {
  const profile = readProfileForMutation();
  if (!profile) return cachedProfile ?? emptyProfile();
  const next: TasteProfileV1 = {
    ...profile,
    explicitFeedback: { ...explicitFeedback },
  };
  writeProfile(next);
  return rebuildTasteProfile();
}

export function scoreTrackForTaste(envelope: MediaEnvelope): number {
  const profile = getTasteProfile();
  const id = envelope.envelopeId?.trim();
  let score = 0;
  if (id) score += profile.trackAffinity[id] ?? 0;
  score += profile.artistAffinity[artistAffinityKey(envelope.artist ?? '')] ?? 0;
  if (envelope.album) {
    score += profile.albumAffinity[albumAffinityKey(envelope.artist ?? '', envelope.album)] ?? 0;
  }
  return score;
}

export type TasteRecipeWeightInput = {
  genreAffinity: Record<string, number>;
  artistAffinity: Record<string, number>;
};

/** Merge federated taste recipe weights into the local profile (no track IDs). */
export function mergeTasteRecipeWeights(
  weights: TasteRecipeWeightInput,
  strength = 0.5,
): TasteProfileV1 {
  const profile = readProfileForMutation();
  if (!profile) return cachedProfile ?? emptyProfile();
  const scale = Math.max(0, Math.min(1, strength));

  for (const [genre, weight] of Object.entries(weights.genreAffinity ?? {})) {
    const key = normalizeIdentityKey(genre.trim());
    if (!key || !Number.isFinite(weight)) continue;
    addToMap(profile.genreAffinity, key, weight * scale);
  }

  for (const [artist, weight] of Object.entries(weights.artistAffinity ?? {})) {
    if (!artist.trim() || !Number.isFinite(weight)) continue;
    addToMap(profile.artistAffinity, artistAffinityKey(artist), weight * scale);
  }

  profile.updatedAt = Date.now();
  writeProfile(profile);
  return rebuildTasteProfile();
}

/** Smart playlist star rating: like=5, dislike=0, neutral from track affinity. */
export function getSmartPlaylistRating(envelopeId: string): number {
  const id = envelopeId?.trim();
  if (!id) return 0;
  const profile = getTasteProfile();
  const explicit = profile.explicitFeedback[id];
  if (explicit === 'like') return 5;
  if (explicit === 'dislike') return 0;
  const affinity = profile.trackAffinity[id] ?? 0;
  if (affinity <= 0) return 1;
  return Math.min(4, Math.max(2, Math.round(affinity)));
}
