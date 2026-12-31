import type { MediaEnvelope } from './sandboxLayer1';
import { getSyncCachedPlayable } from './trackPrefetch';
import { usesIntervalSeekTransport } from './spokenWordPlayback';

/** File offset for a queue index when tracks share one album-length stream. */
export function cumulativeQueueOffset(
  queue: MediaEnvelope[],
  index: number,
): number {
  let offset = 0;
  for (let i = 0; i < index; i += 1) {
    const d = queue[i]?.durationSeconds ?? 0;
    if (d > 0) offset += d;
  }
  return offset;
}

export function resolveQueueTrackSeekTarget(
  queue: MediaEnvelope[],
  index: number,
): number {
  return cumulativeQueueOffset(queue, Math.max(0, index));
}

/**
 * Restart the active media item, not a position on the global queue. A nonzero
 * offset belongs only to a verified continuous album stream. Null holds an
 * ambiguous/stale restart rather than seeking an unrelated position.
 */
export function resolveCurrentQueueRestartTarget(input: {
  queue: MediaEnvelope[];
  index: number;
  active: MediaEnvelope | null;
  streamSeconds: number;
  positionSeconds: number;
}): number | null {
  const { queue, index, active } = input;
  const liveUrl = active?.url?.trim() ?? '';
  const liveId = active?.envelopeId?.trim() ?? '';
  if (!active || !liveId || !liveUrl) return null;
  const validDuration = (n: number) => Number.isFinite(n) && n > 0;
  const stream = input.streamSeconds; // measured active-sink duration only
  const current = queue[index];
  if (queue.length === 0) return validDuration(stream) ? 0 : null;
  if (!current || current.envelopeId !== active.envelopeId
      || queue.filter(item => item.envelopeId === active.envelopeId).length !== 1) return null;
  // Match the same resolved URL authority used by the existing in-place queue route.
  const urls = queue.map(item => getSyncCachedPlayable(item)?.url?.trim() || item.url?.trim() || '');
  const matches = urls.flatMap((url, i) => url === liveUrl ? [i] : []);
  const trackLength = current.durationSeconds;
  const near = (a: number, b: number, tolerance: number) =>
    validDuration(a) && validDuration(b) && Math.abs(a - b) <= tolerance;
  const localTimeline = near(stream, trackLength, Math.max(2, trackLength * 0.01));
  if (!matches.some(i => i !== index)) {
    // A resolved live URL can replace an empty/stale catalog URL. Require the
    // correct live identity and matching local duration; never infer queue time.
    return localTimeline ? 0 : null;
  }
  if (!matches.includes(index)) return null;
  const first = matches[0];
  const last = matches[matches.length - 1];
  if (last - first + 1 !== matches.length) return null;
  const group = queue.slice(first, last + 1);
  const album = current.album?.trim();
  const artist = current.artist?.trim();
  if (!album || !artist || active.album?.trim() !== album || active.artist?.trim() !== artist
      || group.some(item => item.album?.trim() !== album || item.artist?.trim() !== artist
        || !validDuration(item.durationSeconds))
      || new Set(group.map(item => item.envelopeId)).size !== group.length) return null;
  const total = group.reduce((sum, item) => sum + item.durationSeconds, 0);
  // The contiguous group must cover the measured file, not just share a URL.
  // A small bounded tolerance permits duration rounding without inventing gaps.
  if (!near(stream, total, Math.min(10, Math.max(2, group.length * 0.5)))) return null;
  const offset = cumulativeQueueOffset(group, index - first);
  const position = input.positionSeconds;
  // A current item identity with a clock in another segment is not yet
  // authoritative for this offset (e.g. held metadata during an adoption).
  return Number.isFinite(position) && position >= offset - 2 && position <= offset + trackLength + 2
    && offset + trackLength <= stream + 2 && offset < stream ? offset : null;
}

/**
 * Resolve a local file offset only when the active envelope and the queue
 * identify one continuous album stream. Unrelated queue entries are not
 * part of that file's clock. A partial homogeneous queue keeps its existing
 * prefix-zero album convention; a group inside a mixed queue must cover the
 * measured file before its local origin is known.
 */
export function resolveQueueInPlaceTrackSeekTarget(
  queue: MediaEnvelope[],
  currentIndex: number,
  targetIndex: number,
  active: MediaEnvelope | null,
  currentStreamUrl: string,
  streamSeconds: number,
): number | null {
  const validDuration = (n: number) => Number.isFinite(n) && n > 0;
  if (!Number.isInteger(currentIndex) || !Number.isInteger(targetIndex) ||
      currentIndex < 0 || targetIndex < 0 || targetIndex === currentIndex ||
      !validDuration(streamSeconds)) return null;
  const current = queue[currentIndex];
  const target = queue[targetIndex];
  const liveUrl = currentStreamUrl?.trim() ?? '';
  if (!current || !target || !active || !liveUrl || active.url?.trim() !== liveUrl ||
      !current.envelopeId?.trim() || active.envelopeId !== current.envelopeId ||
      !target.envelopeId?.trim() || target.envelopeId === current.envelopeId ||
      usesIntervalSeekTransport(active.envelopeId) || usesIntervalSeekTransport(target.envelopeId)) return null;

  // Read each resolved URL at most once, and reject a foreign cache identity.
  const resolvedUrl = (item: MediaEnvelope): string => {
    const cached = getSyncCachedPlayable(item);
    if (cached && cached.envelopeId !== item.envelopeId) return '';
    return cached?.url?.trim() || item.url?.trim() || '';
  };
  if (resolvedUrl(current) !== liveUrl || resolvedUrl(target) !== liveUrl) return null;
  const matches = queue.flatMap((item, i) =>
    i === currentIndex || i === targetIndex || resolvedUrl(item) === liveUrl ? [i] : []);
  const first = matches[0];
  const last = matches[matches.length - 1];
  if (last - first + 1 !== matches.length) return null;
  const group = queue.slice(first, last + 1);
  const artist = current.artist?.trim();
  const album = current.album?.trim();
  if (!artist || !album ||
      (active.artist?.trim() && active.artist.trim() !== artist) ||
      (active.album?.trim() && active.album.trim() !== album) ||
      group.some(item => item.artist?.trim() !== artist || item.album?.trim() !== album ||
        !item.envelopeId?.trim() || usesIntervalSeekTransport(item.envelopeId) ||
        !validDuration(item.durationSeconds)) ||
      new Set(group.map(item => item.envelopeId)).size !== group.length ||
      queue.filter(item => item.envelopeId === current.envelopeId).length !== 1 ||
      queue.filter(item => item.envelopeId === target.envelopeId).length !== 1) return null;
  const years = new Set([...group, active].map(item => item.releaseYear?.trim()).filter(Boolean));
  if (years.size > 1) return null;

  const total = group.reduce((sum, item) => sum + item.durationSeconds, 0);
  const tolerance = Math.min(10, Math.max(2, group.length * 0.5));
  if (!validDuration(total) || total > streamSeconds + tolerance) return null;
  if (group.length !== queue.length && Math.abs(streamSeconds - total) > tolerance) return null;
  const offset = cumulativeQueueOffset(group, targetIndex - first);
  const currentOffset = cumulativeQueueOffset(group, currentIndex - first);
  if (!Number.isFinite(offset) || offset >= streamSeconds ||
      offset + target.durationSeconds > streamSeconds + 2 ||
      currentOffset >= streamSeconds || currentOffset + current.durationSeconds > streamSeconds + 2) return null;
  return offset;
}

/** Legacy predicate for an explicitly supplied current queue item and stream. */
export function shouldSeekQueueTrackInPlace(
  queue: MediaEnvelope[],
  currentIndex: number,
  targetIndex: number,
  currentStreamUrl: string,
  streamSeconds: number,
  _catalogSeconds: number,
): boolean {
  const current = queue[currentIndex];
  return resolveQueueInPlaceTrackSeekTarget(
    queue, currentIndex, targetIndex,
    current ? { ...current, url: currentStreamUrl } : null,
    currentStreamUrl, streamSeconds,
  ) !== null;
}
