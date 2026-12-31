import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, GripVertical, ListMusic, ListPlus, Play, Trash2, X } from 'lucide-react';
import type { MediaEnvelope } from '../sandboxLayer1';
import type { StoredPlayHit } from '../playHistory';
import { proxiedArtworkUrl } from '../displaySanitize';
import { seedGradient } from '../seedGradient';
import { useDismissableOverlay } from '../hooks/useDismissableOverlay';
import PlayerArtistLink from './PlayerArtistLink';
import WhyPickedPanel from './discovery/WhyPickedPanel';
import SovereignUpNextPanel from './SovereignUpNextPanel';
import { useTranslation } from '../i18n';
import { resolveQueueNowPlaying, resolveQueueUpNext } from '../playbackSession';

export type QueueDrawerTab = 'queue' | 'suggested';

export interface QueueDrawerProps {
  open: boolean;
  onClose: () => void;
  playQueue: MediaEnvelope[];
  queueIndex: number;
  activeEnvelope?: MediaEnvelope | null;
  hasActivePlayback?: boolean;
  recentHistory: StoredPlayHit[];
  suggestedTracks?: MediaEnvelope[];
  mobile?: boolean;
  showPlayerBarOffset?: boolean;
  onRemove: (index: number) => void;
  onReorderUpNext: (fromRelative: number, toRelative: number) => void;
  onClear: () => void;
  onSaveAsPlaylist: (name: string) => void;
  onAddSuggested?: (env: MediaEnvelope) => void;
  onPlaySuggested?: (env: MediaEnvelope) => void;
  onGoToArtist?: (artist: string) => void;
  onGoToAlbum?: (artist: string, album: string) => void;
}

function SuggestedTrackRow({
  env,
  onGoToArtist,
  onGoToAlbum,
  onPlaySuggested,
  onAddSuggested,
  playLabel,
  addLabel,
}: {
  env: MediaEnvelope;
  onGoToArtist?: (artist: string) => void;
  onGoToAlbum?: (artist: string, album: string) => void;
  onPlaySuggested?: (env: MediaEnvelope) => void;
  onAddSuggested?: (env: MediaEnvelope) => void;
  playLabel: string;
  addLabel: string;
}) {
  const [whyOpen, setWhyOpen] = useState(false);
  return (
    <>
      <div className="queue-drawer-row queue-drawer-row--suggested group">
        <TrackBadge title={env.title} artworkUrl={env.artworkUrl} />
        <div className="queue-drawer-row-text min-w-0 flex-1">
          <p className="queue-drawer-row-title truncate">{env.title}</p>
          {onGoToArtist ? (
            <PlayerArtistLink
              artist={env.artist || ''}
              album={env.album}
              onGoToArtist={onGoToArtist}
              onGoToAlbum={onGoToAlbum}
              className="queue-drawer-row-artist truncate"
            />
          ) : (
            <p className="queue-drawer-row-artist truncate">{env.artist || '—'}</p>
          )}
        </div>
        <div className="queue-drawer-suggested-actions">
          <button
            type="button"
            className="queue-drawer-suggested-btn touch-manipulation"
            aria-label="Why this song"
            onClick={() => setWhyOpen((v) => !v)}
          >
            Why?
          </button>
          {onPlaySuggested ? (
            <button
              type="button"
              className="queue-drawer-suggested-btn touch-manipulation"
              aria-label={playLabel}
              onClick={() => onPlaySuggested(env)}
            >
              <Play className="w-4 h-4 ml-0.5" />
            </button>
          ) : null}
          {onAddSuggested ? (
            <button
              type="button"
              className="queue-drawer-suggested-btn touch-manipulation"
              aria-label={addLabel}
              onClick={() => onAddSuggested(env)}
            >
              <ListPlus className="w-4 h-4" />
            </button>
          ) : null}
        </div>
      </div>
      {whyOpen ? (
        <div className="queue-drawer-why-panel">
          <WhyPickedPanel envelope={env} />
        </div>
      ) : null}
    </>
  );
}

function TrackBadge({
  title,
  artworkUrl,
  muted,
}: {
  title: string;
  artworkUrl?: string;
  muted?: boolean;
}) {
  const art = proxiedArtworkUrl(artworkUrl) ?? artworkUrl ?? '';
  return (
    <div
      className={`queue-drawer-badge shrink-0 ${muted ? 'queue-drawer-badge--muted' : ''}`}
      style={{
        background: art
          ? `url(${art}) center/cover no-repeat, ${seedGradient(title)}`
          : seedGradient(title),
      }}
      aria-hidden
    />
  );
}

/** Only expose relative moves when the presented rows are the exact queue suffix. */
export function canReorderDrawerUpNext(playQueue: MediaEnvelope[], queueIndex: number, rows: MediaEnvelope[]): boolean {
  if (!Number.isInteger(queueIndex) || queueIndex < -1 || queueIndex >= playQueue.length) return false;
  const start = queueIndex + 1;
  return rows.length === playQueue.length - start && rows.every((row, index) => row === playQueue[start + index]);
}

export function moveDrawerUpNext(index: number, count: number, direction: -1 | 1, onReorder: (from: number, to: number) => void): void {
  if (!Number.isInteger(index) || !Number.isInteger(count) || (direction !== -1 && direction !== 1)) return;
  const target = index + direction;
  if (index < 0 || index >= count || target < 0 || target >= count) return;
  onReorder(index, target);
}

type DrawerOccurrence = { envelope: MediaEnvelope; key: number };
type DrawerMoveIntent = {
  before: MediaEnvelope[];
  from: number;
  to: number;
  source: HTMLButtonElement | null;
};

const DRAWER_DRAG_TOKEN_TYPE = 'application/x-sandbox-queue-drag';
// Drag authority must not restart when the drawer unmounts. Each mounted
// drawer shares this module-session sequence; exhaustion fails closed.
let nextDrawerDragToken = 0;
type DrawerDragIntent = {
  token: string;
  queue: MediaEnvelope[];
  queueIndex: number;
  rows: MediaEnvelope[];
  from: number;
  source: MediaEnvelope;
};

/** Reconcile queue occurrences by reference, applying the requested move to occurrence tokens
 * only when the authoritative next order exactly matches AND differs observably from before.
 * Identical-reference swaps with no visible order change cannot prove acknowledgement:
 * preserve their original tokens and do not transfer focus. */
export function reconcileDrawerOccurrences(previous: DrawerOccurrence[], rows: MediaEnvelope[], nextKey: number, intent: DrawerMoveIntent | null) {
  let ordered = previous;
  let matched = false;
  if (intent && Number.isInteger(intent.from) && Number.isInteger(intent.to) &&
      intent.from >= 0 && intent.from < previous.length && intent.to >= 0 && intent.to < previous.length &&
      intent.from !== intent.to && intent.before.length === previous.length &&
      previous.every((entry, index) => entry.envelope === intent.before[index])) {
    const moved = [...previous];
    moved.splice(intent.to, 0, ...moved.splice(intent.from, 1));
    const observableChange = rows.length !== intent.before.length ||
      rows.some((row, index) => row !== intent.before[index]);
    if (observableChange && moved.length === rows.length && moved.every((entry, index) => entry.envelope === rows[index])) {
      ordered = moved;
      matched = true;
    }
  }
  const buckets = new Map<MediaEnvelope, { entries: DrawerOccurrence[]; offset: number }>();
  for (const entry of ordered) {
    const bucket = buckets.get(entry.envelope);
    if (bucket) bucket.entries.push(entry);
    else buckets.set(entry.envelope, { entries: [entry], offset: 0 });
  }
  const entries = rows.map((envelope) => {
    const bucket = buckets.get(envelope);
    return bucket && bucket.offset < bucket.entries.length
      ? bucket.entries[bucket.offset++]
      : { envelope, key: nextKey++ };
  });
  return { entries, nextKey, matched };
}

export function drawerMoveLabel(title: string, artist: string | undefined, index: number, count: number, direction: -1 | 1): string {
  return `Move ${title}${artist ? ` by ${artist}` : ''}, Up Next item ${index + 1} of ${count}, ${direction < 0 ? 'earlier' : 'later'}`;
}

export function drawerMoveFocusDirection(from: number, to: number, count: number): -1 | 1 {
  const direction = to < from ? -1 : 1;
  return to === 0 ? 1 : to === count - 1 ? -1 : direction;
}

/** The unchanged projection returns references in source order; map occurrence, not ID. */
export function drawerAbsoluteIndices(playQueue: MediaEnvelope[], rows: MediaEnvelope[], queueIndex: number, nowPlaying: MediaEnvelope | null): (number | undefined)[] {
  const nowId = nowPlaying?.envelopeId?.trim() ?? '';
  // Match resolveQueueUpNext's suffix/filter decision, including its no-current fallback.
  let cursor = playQueue[queueIndex] && playQueue[queueIndex].envelopeId === nowId
    ? queueIndex + 1 : !nowId ? Math.max(0, queueIndex) + 1 : 0;
  return rows.map((row) => {
    while (cursor < playQueue.length && playQueue[cursor] !== row) cursor++;
    return cursor < playQueue.length ? cursor++ : undefined;
  });
}

function followDrawerMoveFocus(intent: DrawerMoveIntent, list: HTMLUListElement | null, count: number): void {
  const source = intent.source;
  if (!source || !list) return;
  const active = document.activeElement;
  // DOM moves may blur even a still-connected button. The active-only interaction
  // guard below cancels the intent on an intervening user focus/pointer/Tab action.
  if (active !== source && active !== document.body) return;
  const direction = drawerMoveFocusDirection(intent.from, intent.to, count);
  const target = list.querySelector<HTMLButtonElement>(`button[data-queue-move-index="${intent.to}"][data-queue-move-direction="${direction}"]`);
  if (target && !target.disabled && target !== active) target.focus();
}

function cancelDrawerFocusIntent(intent: DrawerMoveIntent | null, event: Event): void {
  if (!intent?.source) return;
  const target = event.target;
  if ((event.type === 'keydown' && (event as KeyboardEvent).key === 'Tab') ||
      ((event.type === 'pointerdown' || event.type === 'focusin') &&
       !(target instanceof Node && intent.source.contains(target)))) {
    intent.source = null;
  }
}

function QueueRow({
  env,
  index,
  label,
  muted,
  draggable,
  dragRelativeIndex,
  upNextCount,
  onRemove,
  onBeginDrag,
  onEndDrag,
  onDropDrag,
  onMoveButton,
  onGoToArtist,
  onGoToAlbum,
}: {
  env: MediaEnvelope | StoredPlayHit;
  index?: number;
  label?: string;
  muted?: boolean;
  draggable?: boolean;
  dragRelativeIndex?: number;
  upNextCount?: number;
  onRemove?: (index: number) => void;
  onBeginDrag?: (from: number, transfer: DataTransfer) => boolean;
  onEndDrag?: () => void;
  onDropDrag?: (to: number, transfer: DataTransfer) => void;
  onMoveButton?: (from: number, to: number, source: HTMLButtonElement) => void;
  onGoToArtist?: (artist: string) => void;
  onGoToAlbum?: (artist: string, album: string) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const title = env.title;
  const artist = env.artist;
  const album = 'album' in env ? env.album : undefined;
  const artworkUrl = 'artworkUrl' in env ? env.artworkUrl : undefined;

  return (
    <div
      draggable={draggable}
      onDragStart={(e) => {
        if (!draggable || dragRelativeIndex === undefined || !onBeginDrag?.(dragRelativeIndex, e.dataTransfer)) {
          e.preventDefault();
          return;
        }
        setDragging(true);
      }}
      onDragEnd={() => { setDragging(false); onEndDrag?.(); }}
      onDragOver={(e) => {
        if (!draggable) return;
        e.preventDefault();
      }}
      onDrop={(e) => {
        if (!draggable || dragRelativeIndex === undefined || !onDropDrag) return;
        e.preventDefault();
        onDropDrag(dragRelativeIndex, e.dataTransfer);
        setDragging(false);
      }}
      className={`queue-drawer-row group ${muted ? 'queue-drawer-row--muted' : ''} ${
        dragging ? 'queue-drawer-row--dragging' : ''
      } ${label ? 'queue-drawer-row--active' : ''}`}
    >
      {draggable ? (
        <span
          className="queue-drawer-grip shrink-0"
          aria-hidden
          title="Drag to reorder"
        >
          <GripVertical className="w-3.5 h-3.5" strokeWidth={2} />
        </span>
      ) : null}
      <TrackBadge title={title} artworkUrl={artworkUrl} muted={muted} />
      <div className="queue-drawer-row-text min-w-0 flex-1">
        {label ? (
          <span className="queue-drawer-row-label">{label}</span>
        ) : null}
        <p className="queue-drawer-row-title truncate">{title}</p>
        {onGoToArtist ? (
          <PlayerArtistLink
            artist={artist || ''}
            album={album}
            onGoToArtist={onGoToArtist}
            onGoToAlbum={onGoToAlbum}
            className="queue-drawer-row-artist truncate"
          />
        ) : (
          <p className="queue-drawer-row-artist truncate">{artist || '—'}</p>
        )}
      </div>
      {draggable && dragRelativeIndex !== undefined && upNextCount !== undefined && onMoveButton ? (
        <div className="flex shrink-0 gap-0.5">
          <button
            type="button"
            className="queue-drawer-suggested-btn touch-manipulation focus-accent min-w-[44px] min-h-[44px] disabled:opacity-[0.35]"
            aria-label={drawerMoveLabel(title, artist, dragRelativeIndex, upNextCount, -1)}
            data-queue-move-index={dragRelativeIndex}
            data-queue-move-direction={-1}
            disabled={dragRelativeIndex === 0}
            onClick={(event) => moveDrawerUpNext(dragRelativeIndex, upNextCount, -1, (from, to) => onMoveButton?.(from, to, event.currentTarget))}
          >
            <ChevronUp className="w-4 h-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            className="queue-drawer-suggested-btn touch-manipulation focus-accent min-w-[44px] min-h-[44px] disabled:opacity-[0.35]"
            aria-label={drawerMoveLabel(title, artist, dragRelativeIndex, upNextCount, 1)}
            data-queue-move-index={dragRelativeIndex}
            data-queue-move-direction={1}
            disabled={dragRelativeIndex === upNextCount - 1}
            onClick={(event) => moveDrawerUpNext(dragRelativeIndex, upNextCount, 1, (from, to) => onMoveButton?.(from, to, event.currentTarget))}
          >
            <ChevronDown className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}
      {onRemove !== undefined && index !== undefined ? (
        <button
          type="button"
          onClick={() => onRemove(index)}
          className="queue-drawer-remove touch-manipulation"
          aria-label={`Remove ${title}${dragRelativeIndex !== undefined && upNextCount !== undefined ? `, Up Next item ${dragRelativeIndex + 1} of ${upNextCount}` : ''} from queue`}
        >
          <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
        </button>
      ) : null}
    </div>
  );
}

export default function QueueDrawer({
  open,
  onClose,
  playQueue,
  queueIndex,
  activeEnvelope = null,
  hasActivePlayback = false,
  recentHistory,
  suggestedTracks = [],
  mobile = false,
  showPlayerBarOffset = true,
  onRemove,
  onReorderUpNext,
  onClear,
  onSaveAsPlaylist,
  onAddSuggested,
  onPlaySuggested,
  onGoToArtist,
  onGoToAlbum,
}: QueueDrawerProps) {
  useDismissableOverlay(open, onClose);
  const { t } = useTranslation();
  const [saveOpen, setSaveOpen] = useState(false);
  const [saveName, setSaveName] = useState('');
  const [activeTab, setActiveTab] = useState<QueueDrawerTab>('queue');

  const nowPlaying = useMemo(
    () =>
      resolveQueueNowPlaying(
        playQueue,
        queueIndex,
        activeEnvelope,
        hasActivePlayback,
      ),
    [playQueue, queueIndex, activeEnvelope, hasActivePlayback],
  );
  const upNext = useMemo(
    () => resolveQueueUpNext(playQueue, queueIndex, nowPlaying),
    [playQueue, queueIndex, nowPlaying],
  );
  const committedOccurrences = useRef<{ entries: DrawerOccurrence[]; nextKey: number }>({ entries: [], nextKey: 0 });
  const pendingMove = useRef<DrawerMoveIntent | null>(null);
  const dragIntent = useRef<DrawerDragIntent | null>(null);
  const upNextListRef = useRef<HTMLUListElement>(null);
  // The queue projection already depends on immutable queue/index inputs.
  // Unrelated playback renders must not scan every suffix entry again.
  const allowReorder = useMemo(
    () => canReorderDrawerUpNext(playQueue, queueIndex, upNext),
    [playQueue, queueIndex, upNext],
  );
  const absoluteIndices = useMemo(
    () => drawerAbsoluteIndices(playQueue, upNext, queueIndex, nowPlaying),
    [playQueue, upNext, queueIndex, nowPlaying],
  );
  const occurrenceState = useMemo(
    () => reconcileDrawerOccurrences(committedOccurrences.current.entries, upNext, committedOccurrences.current.nextKey,
      pendingMove.current?.before === upNext ? null : pendingMove.current),
    [upNext],
  );
  useLayoutEffect(() => {
    committedOccurrences.current = occurrenceState;
    const intent = pendingMove.current;
    const drag = dragIntent.current;
    if (!open || activeTab !== 'queue' ||
        (drag && (drag.queue !== playQueue || drag.queueIndex !== queueIndex || drag.rows !== upNext))) {
      dragIntent.current = null;
    }
    if (!open || activeTab !== 'queue') {
      pendingMove.current = null;
    } else if (intent && intent.before !== upNext) {
      pendingMove.current = null;
      if (allowReorder && occurrenceState.matched) followDrawerMoveFocus(intent, upNextListRef.current, upNext.length);
    }
  }, [occurrenceState, upNext, open, activeTab, allowReorder, playQueue, queueIndex]);

  useLayoutEffect(() => {
    if (!open || activeTab !== 'queue') return;
    const cancel = (event: Event) => cancelDrawerFocusIntent(pendingMove.current, event);
    document.addEventListener('pointerdown', cancel, true);
    document.addEventListener('focusin', cancel, true);
    document.addEventListener('keydown', cancel, true);
    return () => {
      document.removeEventListener('pointerdown', cancel, true);
      document.removeEventListener('focusin', cancel, true);
      document.removeEventListener('keydown', cancel, true);
    };
  }, [open, activeTab]);

  const requestMove = (from: number, to: number, source: HTMLButtonElement | null = null) => {
    if (!allowReorder || !Number.isInteger(from) || !Number.isInteger(to) ||
        from < 0 || to < 0 || from >= upNext.length || to >= upNext.length || from === to) return;
    // A memo is a display optimisation, not authority to move a stale row.
    if (!canReorderDrawerUpNext(playQueue, queueIndex, upNext)) return;
    pendingMove.current = { before: upNext, from, to, source: source === document.activeElement ? source : null };
    onReorderUpNext(from, to);
  };
  const beginDrag = (from: number, transfer: DataTransfer): boolean => {
    dragIntent.current = null;
    if (!open || activeTab !== 'queue' || !allowReorder || !Number.isInteger(from) ||
        from < 0 || from >= upNext.length || !canReorderDrawerUpNext(playQueue, queueIndex, upNext)) return false;
    if (nextDrawerDragToken >= Number.MAX_SAFE_INTEGER) return false;
    const token = String(++nextDrawerDragToken);
    try {
      transfer.effectAllowed = 'move';
      transfer.setData('text/plain', String(from));
      transfer.setData(DRAWER_DRAG_TOKEN_TYPE, token);
    } catch {
      return false;
    }
    dragIntent.current = { token, queue: playQueue, queueIndex, rows: upNext, from, source: upNext[from] };
    return true;
  };
  const endDrag = () => { dragIntent.current = null; };
  const dropDrag = (to: number, transfer: DataTransfer) => {
    const intent = dragIntent.current;
    dragIntent.current = null; // A drag authorizes at most one drop.
    if (!intent || !open || activeTab !== 'queue' || intent.queue !== playQueue ||
        intent.queueIndex !== queueIndex || intent.rows !== upNext || upNext[intent.from] !== intent.source) return;
    try {
      if (transfer.getData(DRAWER_DRAG_TOKEN_TYPE) !== intent.token ||
          transfer.getData('text/plain') !== String(intent.from)) return;
    } catch {
      return;
    }
    requestMove(intent.from, to);
  };
  const currentId = nowPlaying?.envelopeId;
  const previouslyPlayed = useMemo(
    () =>
      recentHistory
        .filter((h) => h.envelopeId !== currentId)
        .slice(0, 5),
    [recentHistory, currentId],
  );

  const offsetClass = showPlayerBarOffset ? 'queue-drawer--above-player' : '';
  const mobileClass = mobile ? ' queue-drawer-panel--mobile' : '';

  if (!open) return null;

  const defaultSaveName = `Queue ${new Date().toLocaleDateString()}`;
  const showSuggestedTab = suggestedTracks.length > 0 || mobile;

  return (
    <>
      <button
        type="button"
        className={`queue-drawer-backdrop ${offsetClass}${mobile ? ' queue-drawer-backdrop--mobile' : ''}`}
        aria-label="Close queue"
        onClick={onClose}
      />
      <aside
        className={`queue-drawer-panel ${offsetClass}${mobileClass} queue-drawer-panel--open`}
        role="dialog"
        aria-modal="true"
        aria-label={t('player.queueDrawer.title')}
      >
        <header className="queue-drawer-header">
          <div className="flex items-center gap-2 min-w-0">
            <ListMusic className="w-4 h-4 shrink-0 text-accent" strokeWidth={2} />
            <span className="queue-drawer-heading">{t('player.queueDrawer.title')}</span>
            {activeTab === 'queue' ? (
              <span className="queue-drawer-count">{playQueue.length}</span>
            ) : (
              <span className="queue-drawer-count">{suggestedTracks.length}</span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {activeTab === 'queue' && playQueue.length > 0 ? (
              <button
                type="button"
                onClick={onClear}
                className="queue-drawer-clear touch-manipulation"
              >
                {t('player.queueDrawer.clear')}
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="queue-drawer-close touch-manipulation"
              aria-label="Close queue drawer"
            >
              <X className="w-4 h-4" strokeWidth={2} />
            </button>
          </div>
        </header>

        {showSuggestedTab ? (
          <nav className="queue-drawer-tabs" aria-label={t('player.queueDrawer.tabsAria')}>
            <button
              type="button"
              className={`queue-drawer-tab touch-manipulation${
                activeTab === 'queue' ? ' queue-drawer-tab--active' : ''
              }`}
              onClick={() => setActiveTab('queue')}
            >
              {t('player.queueDrawer.tabQueue')}
            </button>
            <button
              type="button"
              className={`queue-drawer-tab touch-manipulation${
                activeTab === 'suggested' ? ' queue-drawer-tab--active' : ''
              }`}
              onClick={() => setActiveTab('suggested')}
            >
              {t('player.queueDrawer.tabSuggested')}
            </button>
          </nav>
        ) : null}

        {activeTab === 'queue' ? <SovereignUpNextPanel /> : null}

        <div className="queue-drawer-body music-scrollbar">
          {activeTab === 'suggested' ? (
            suggestedTracks.length === 0 ? (
              <p className="queue-drawer-empty">{t('player.queueDrawer.suggestedEmpty')}</p>
            ) : (
              <section className="queue-drawer-section">
                <ul className="queue-drawer-list">
                  {suggestedTracks.map((env) => (
                    <li key={env.envelopeId}>
                      <SuggestedTrackRow
                        env={env}
                        onGoToArtist={onGoToArtist}
                        onGoToAlbum={onGoToAlbum}
                        onPlaySuggested={onPlaySuggested}
                        onAddSuggested={onAddSuggested}
                        playLabel={t('player.play')}
                        addLabel={t('player.queueDrawer.addSuggested')}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            )
          ) : !nowPlaying && playQueue.length === 0 ? (
            <p className="queue-drawer-empty">{t('player.queueDrawer.empty')}</p>
          ) : (
            <>
              {nowPlaying ? (
                <section className="queue-drawer-section queue-drawer-section--now">
                  <h3 className="queue-drawer-section-title">Now Playing</h3>
                  <QueueRow
                    env={nowPlaying}
                    label="Now"
                    onGoToArtist={onGoToArtist}
                    onGoToAlbum={onGoToAlbum}
                  />
                </section>
              ) : null}

              {previouslyPlayed.length > 0 ? (
                <section className="queue-drawer-section">
                  <h3 className="queue-drawer-section-title">Recently Played</h3>
                  <ul className="queue-drawer-list">
                    {previouslyPlayed.map((hit) => (
                      <li key={hit.envelopeId}>
                        <QueueRow env={hit} muted />
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {upNext.length > 0 ? (
                <section className="queue-drawer-section">
                  <h3 className="queue-drawer-section-title">Up Next</h3>
                  <ul ref={upNextListRef} className="queue-drawer-list">
                    {upNext.map((env, relIdx) => {
                      const absIdx = absoluteIndices[relIdx];
                      return (
                        <li key={occurrenceState.entries[relIdx].key}>
                          <QueueRow
                            env={env}
                            index={absIdx}
                            draggable={allowReorder && upNext.length > 1}
                            dragRelativeIndex={relIdx}
                            upNextCount={upNext.length}
                            onRemove={onRemove}
                            onBeginDrag={beginDrag}
                            onEndDrag={endDrag}
                            onDropDrag={dropDrag}
                            onMoveButton={requestMove}
                          />
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}
            </>
          )}
        </div>

        <footer className="queue-drawer-footer">
          {activeTab === 'queue' && (saveOpen ? (
            <div className="queue-drawer-save-form">
              <input
                type="text"
                value={saveName}
                onChange={(e) => setSaveName(e.target.value)}
                placeholder={defaultSaveName}
                className="queue-drawer-save-input focus-accent"
                aria-label="Playlist name"
              />
              <button
                type="button"
                disabled={playQueue.length === 0}
                className="queue-drawer-save-confirm touch-manipulation"
                onClick={() => {
                  onSaveAsPlaylist(saveName.trim() || defaultSaveName);
                  setSaveName('');
                  setSaveOpen(false);
                }}
              >
                Save
              </button>
              <button
                type="button"
                className="queue-drawer-save-cancel touch-manipulation"
                onClick={() => {
                  setSaveOpen(false);
                  setSaveName('');
                }}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={playQueue.length === 0}
              className="queue-drawer-save-btn touch-manipulation"
              onClick={() => setSaveOpen(true)}
            >
              {t('player.queueDrawer.saveAsPlaylist')}
            </button>
          ))}
        </footer>
      </aside>
    </>
  );
}
