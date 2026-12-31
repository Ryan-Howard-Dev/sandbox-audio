/**
 * Metadata conflict queue when two devices edit the same locker track.
 */

import type { LockerSyncManifestEntry } from './lockerSync';
import type { LockerEntry } from './lockerStorage';
import { prefsGetItem, prefsSetItem } from './prefsStorage';

export type LockerMetadataConflict = {
  trackId: string;
  localTitle: string;
  localArtist: string;
  localAlbum?: string;
  remoteTitle: string;
  remoteArtist: string;
  remoteAlbum?: string;
  remoteRow: LockerSyncManifestEntry;
  detectedAt: number;
};

export const LOCKER_SYNC_CONFLICTS_KEY = 'sandbox_locker_sync_conflicts';
export const LOCKER_SYNC_CONFLICTS_EVENT = 'sandbox-locker-sync-conflicts';

function loadRaw(): LockerMetadataConflict[] {
  try {
    const raw = prefsGetItem(LOCKER_SYNC_CONFLICTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as LockerMetadataConflict[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRaw(conflicts: LockerMetadataConflict[]): void {
  const serialized = JSON.stringify(conflicts);
  try {
    // A denied write or a mismatched readback cannot acknowledge retirement.
    // The persisted preference, not the proposed array, owns the UI event.
    if (prefsSetItem(LOCKER_SYNC_CONFLICTS_KEY, serialized) === false ||
        prefsGetItem(LOCKER_SYNC_CONFLICTS_KEY) !== serialized) return;
  } catch {
    return;
  }
  window.dispatchEvent(new CustomEvent(LOCKER_SYNC_CONFLICTS_EVENT, { detail: conflicts }));
}

export function loadLockerSyncConflicts(): LockerMetadataConflict[] {
  return loadRaw();
}

export function clearLockerSyncConflict(trackId: string, expected?: LockerMetadataConflict): void {
  const stored = loadRaw();
  // An asynchronous resolver may only retire the exact decision it captured.
  if (expected && !stored.some(c => c.trackId === trackId && JSON.stringify(c) === JSON.stringify(expected))) return;
  saveRaw(stored.filter((c) => c.trackId !== trackId || (expected && JSON.stringify(c) !== JSON.stringify(expected))));
}

function metadataDiffers(local: LockerEntry, remote: LockerSyncManifestEntry): boolean {
  const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase();
  return (
    norm(local.title) !== norm(remote.title) ||
    norm(local.artist) !== norm(remote.artist) ||
    norm(local.albumName) !== norm(remote.albumName)
  );
}

/** Queue a conflict when remote metadata would overwrite a playable local track. */
export function maybeQueueMetadataConflict(
  local: LockerEntry,
  remote: LockerSyncManifestEntry,
): boolean {
  if (local.userMetadataLocked === true) return true;
  if (!local.url?.trim()) return false;
  if (!metadataDiffers(local, remote)) return false;
  if ((remote.addedAt ?? 0) <= (local.addedAt ?? 0)) return false;

  const stored = loadRaw();
  const prior = stored.find((c) => c.trackId === local.id);
  if (prior?.remoteRow) {
    // The manifest merge already uses addedAt for last-write-wins. Do not regress
    // an unresolved candidate when an older device manifest is replayed.
    if ((prior.remoteRow.addedAt ?? 0) > (remote.addedAt ?? 0)) {
      // A stale remote replay cannot replace the candidate, but do not keep a
      // stale local-side label after an unlocked repair changed current metadata.
      if (prior.localTitle !== local.title || prior.localArtist !== local.artist || prior.localAlbum !== local.albumName) {
        saveRaw(stored.map(c => c === prior ? {
          ...c, localTitle: local.title, localArtist: local.artist, localAlbum: local.albumName,
        } : c));
      }
      return true;
    }

    // Repeated delivery is still a conflict, but not a fresh notification.
    // These manifest fields are scalar; compare values, not JSON key order.
    const keys = new Set<keyof LockerSyncManifestEntry>([
      ...Object.keys(prior.remoteRow) as (keyof LockerSyncManifestEntry)[],
      ...Object.keys(remote) as (keyof LockerSyncManifestEntry)[],
    ]);
    if (
      prior.localTitle === local.title &&
      prior.localArtist === local.artist &&
      prior.localAlbum === local.albumName &&
      [...keys].every((key) => prior.remoteRow[key] === remote[key])
    ) return true;
  }

  const conflicts = stored.filter((c) => c.trackId !== local.id);
  conflicts.push({
    trackId: local.id,
    localTitle: local.title,
    localArtist: local.artist,
    localAlbum: local.albumName,
    remoteTitle: remote.title,
    remoteArtist: remote.artist,
    remoteAlbum: remote.albumName,
    remoteRow: remote,
    detectedAt: Date.now(),
  });
  saveRaw(conflicts);
  return true;
}

/** Retire only strictly superseded candidates after an accepted ordinary import has
 * been read back. A concurrent newer candidate or local lock/removal stays intact. */
export function retireLockerSyncConflictsForAcceptedMetadata(
  accepted: ReadonlyMap<string, LockerSyncManifestEntry>,
  current: readonly LockerEntry[],
): void {
  if (accepted.size === 0) return;
  const stored = loadRaw();
  if (stored.length === 0) return;
  const currentById = new Map(current.map(row => [row.id, row]));
  const remaining = stored.filter(conflict => {
    const remote = accepted.get(conflict.trackId);
    const local = currentById.get(conflict.trackId);
    if (!remote || !local || !local.url?.trim() || local.userMetadataLocked ||
        !Number.isFinite(remote.addedAt) || !(remote.addedAt > (conflict.remoteRow?.addedAt ?? 0)) ||
        local.addedAt > remote.addedAt || local.title !== remote.title || local.artist !== remote.artist ||
        local.durationSeconds !== remote.durationSeconds ||
        (remote.albumName !== undefined && local.albumName !== remote.albumName) ||
        (remote.releaseYear !== undefined && local.releaseYear !== remote.releaseYear) ||
        (remote.userMetadataLocked !== undefined && local.userMetadataLocked !== remote.userMetadataLocked)) return true;
    return false;
  });
  if (remaining.length !== stored.length) saveRaw(remaining);
}

export function dismissAllLockerSyncConflicts(): void {
  saveRaw([]);
}
