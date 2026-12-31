import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Download, FileText, Magnet, Play, Search, ShieldAlert, Smartphone } from 'lucide-react';
import LockerMoreMenu from '../components/LockerMoreMenu';
import type { MediaEnvelope } from '../sandboxLayer1';
import AudiobookDiscoverPanel from '../components/audiobooks/AudiobookDiscoverPanel';
import { EmbeddedChapterList } from '../components/audiobooks/EmbeddedChapterList';
import { parseBookSeries, recommendRelatedBooks } from '../bookSeries';
import AudiobookAcquirePanel from '../components/audiobooks/AudiobookAcquirePanel';
import {
  checkDeviceMusicScanPermission,
  isDeviceMusicScanAvailable,
  requestDeviceMusicScanPermission,
  scanDeviceAudiobooks,
  type DeviceMusicScanProgress,
} from '../deviceMusicScan';
import { filterAudiobookScanHits } from '../lockerUploadFilter';
import { AUDIOBOOK_ENVELOPE_PREFIX, audiobookHitToEnvelope } from '../audiobookPlayback';
import {
  applyAudiobookEnrichment,
  audiobookOrigin,
  groupAudiobookHits,
  saveAudiobookSeeds,
  type AudiobookBook,
  type AudiobookOrigin,
} from '../audiobookLibrary';
import {
  enrichAudiobookList,
  type AudiobookMetaEnrichment,
} from '../audiobookMetadata';
import { formatTime } from './theme';
import { useTranslation } from '../i18n';
import { proxiedArtworkUrl } from '../displaySanitize';
import { audiobookBookKeyFromEnvelopeId, getAudiobookProgress } from '../audiobookProgress';
import DocumentShelf from '../components/audiobooks/DocumentShelf';
import BookShelf from '../components/audiobooks/BookShelf';
import { seedGradient } from '../seedGradient';
import { fetchAudiobookDescription } from '../audiobookDescription';
import './AudiobookReadingRoom.css';

export interface AudiobooksViewProps {
  onPlay: (envelope: MediaEnvelope) => void;
  onPlayAlbum?: (
    envelopes: MediaEnvelope[],
    shuffle?: boolean,
    resume?: { startIndex: number; startSeconds: number },
  ) => void;
  onPrimePlay?: (envelope: MediaEnvelope) => void;
  activeEnvelopeId?: string | null;
  /** Confirmed current catalogue chapter; null explicitly clears speculative selection. */
  catalogActiveEnvelopeId?: string | null;
  /** Playhead of whatever is playing, so an open book can highlight the chapter you are in. */
  playheadSeconds?: number;
  onError?: (message: string) => void;
  onSuccess?: (message: string) => void;
  onOpenAcquireSettings?: () => void;
  onOpenDownloads?: () => void;
  downloadAttentionCount?: number;
  /** Android hardware back — pop book detail drill-down. */
  drillBackRef?: React.MutableRefObject<(() => boolean) | null>;
}

type Phase = 'idle' | 'permission' | 'scanning' | 'enriching' | 'ready' | 'error';

function isPermissionError(message: string): boolean {
  return /permission|denied|audio read/i.test(message);
}

/** Automatic activation for these local horizontal tablists. Native click handlers remain
 * the single routing path; tab movement never triggers playback or a hidden Acquire action. */
function navigateAudiobookTabs(event: React.KeyboardEvent<HTMLDivElement>): void {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const tabs: HTMLButtonElement[] = Array.from(
    event.currentTarget.querySelectorAll(':scope > button[role="tab"]:not([disabled])') as NodeListOf<HTMLButtonElement>,
  );
  const current = tabs.indexOf(event.target as HTMLButtonElement);
  if (current < 0 || tabs.length === 0) return;
  let index: number;
  if (event.key === 'Home') index = 0;
  else if (event.key === 'End') index = tabs.length - 1;
  else if (event.key === 'ArrowLeft') index = (current - 1 + tabs.length) % tabs.length;
  else if (event.key === 'ArrowRight') index = (current + 1) % tabs.length;
  else return;
  event.preventDefault();
  event.stopPropagation();
  const destination = tabs[index]!;
  destination.focus();
  // The transient Acquire tab has an explicit click-to-exit affordance. Moving focus onto the
  // already selected tab must not accidentally trigger it (e.g. End while Acquire is active).
  if (destination.getAttribute('aria-selected') !== 'true') destination.click();
}

export default function AudiobooksView({
  onPlay,
  onPlayAlbum,
  onPrimePlay,
  activeEnvelopeId,
  catalogActiveEnvelopeId = activeEnvelopeId,
  playheadSeconds,
  onError,
  onSuccess,
  onOpenAcquireSettings,
  onOpenDownloads,
  downloadAttentionCount = 0,
  drillBackRef,
}: AudiobooksViewProps) {
  const { t } = useTranslation();
  // Pillar spine, matching Music (Library/Discover) and Podcasts (Library/Discover):
  // 'device' is the Library tab, split by origin into Downloaded vs On device.
  const [tab, setTab] = useState<'discover' | 'acquire' | 'device' | 'documents' | 'ebooks'>('device');
  const mainTabListRef = useRef<HTMLDivElement | null>(null);
  // Acquire enters via the Library menu. Its selected tab appears only on that route, so move
  // focus to it after the old menu trigger is removed rather than leaving keyboard focus on body.
  useEffect(() => {
    if (tab === 'acquire') mainTabListRef.current?.querySelector<HTMLButtonElement>(
      '[role="tab"][aria-selected="true"]',
    )?.focus();
  }, [tab]);
  const [libraryOrigin, setLibraryOrigin] = useState<AudiobookOrigin | 'all'>('all');
  const [libraryMenuOpen, setLibraryMenuOpen] = useState(false);
  // Format-native grouping: books group by AUTHOR, not "artist" — the audiobook
  // equivalent of the music locker's artist view.
  const [libraryGroup, setLibraryGroup] = useState<'books' | 'authors'>('books');
  const [openAuthor, setOpenAuthor] = useState<string | null>(null);
  const discoverDrillBackRef = useRef<(() => boolean) | null>(null);
  const [books, setBooks] = useState<AudiobookBook[]>([]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [librarySearchOpen, setLibrarySearchOpen] = useState(false);
  const [libraryQuery, setLibraryQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<DeviceMusicScanProgress | null>(null);
  const [enrichDone, setEnrichDone] = useState(0);
  const [enrichTotal, setEnrichTotal] = useState(0);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [bookDescription, setBookDescription] = useState<string | null>(null);
  const autoStartedRef = useRef(false);

  const selected = useMemo(
    () => books.find((b) => b.key === selectedKey) ?? null,
    [books, selectedKey],
  );

  // Derived, never stored: a scan can add a book at any moment and a cached list would be stale
  // the instant it did.
  const related = useMemo(
    () => (selected ? recommendRelatedBooks(selected, books) : []),
    [selected, books],
  );
  const seriesOfSelected = useMemo(
    () => (selected ? parseBookSeries(selected.title) : null),
    [selected],
  );

  /*
   * Land on Discover only when there is genuinely no library to land on. Unlike podcasts the
   * book list comes from an async device scan, so this cannot be decided at mount — it waits
   * for the scan to settle, fires once, and bails if the user already navigated, so it can
   * never yank a tab out from under them.
   */
  const landingResolvedRef = useRef(false);
  useEffect(() => {
    if (landingResolvedRef.current) return;
    if (phase === 'scanning' || phase === 'enriching') return;
    landingResolvedRef.current = true;
    if (books.length === 0 && tab === 'device') setTab('discover');
  }, [phase, books.length, tab]);

  /*
   * File tags carry no synopsis, so the detail page had nothing to say about a book. Look one
   * up on open (cached, so once per book) and drop it if the user navigates away first.
   */
  useEffect(() => {
    setBookDescription(null);
    if (!selected) return;
    let cancelled = false;
    void fetchAudiobookDescription(selected.title, selected.author).then((text) => {
      if (!cancelled) setBookDescription(text);
    });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  // Persist author/title seeds so the search sheet can build a personalised Books row
  // without running its own device scan.
  useEffect(() => {
    if (books.length > 0) saveAudiobookSeeds(books);
  }, [books]);

  const originCounts = useMemo(() => {
    let downloaded = 0;
    for (const b of books) if (audiobookOrigin(b) === 'downloaded') downloaded += 1;
    return { downloaded, uploaded: books.length - downloaded };
  }, [books]);

  const originFiltered = useMemo(
    () =>
      libraryOrigin === 'all'
        ? books
        : books.filter((b) => audiobookOrigin(b) === libraryOrigin),
    [books, libraryOrigin],
  );

  /** Books grouped by author — the audiobook analogue of the music locker's artists. */
  const authors = useMemo(() => {
    const map = new Map<string, AudiobookBook[]>();
    for (const b of originFiltered) {
      const key = (b.author || 'Unknown author').trim();
      const bucket = map.get(key);
      if (bucket) bucket.push(b);
      else map.set(key, [b]);
    }
    return [...map.entries()]
      .map(([name, list]) => ({ name, books: list }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [originFiltered]);

  const visibleBooks = useMemo(() => {
    const scoped =
      libraryGroup === 'authors' && openAuthor
        ? originFiltered.filter((b) => (b.author || 'Unknown author').trim() === openAuthor)
        : originFiltered;
    // Local filter over books already on the device — instant, no submit, matching Music.
    const q = libraryQuery.trim().toLowerCase();
    if (!q) return scoped;
    return scoped.filter(
      (b) => b.title.toLowerCase().includes(q) || b.author?.toLowerCase().includes(q),
    );
  }, [originFiltered, libraryGroup, openAuthor, libraryQuery]);

  const playBook = useCallback(
    (book: AudiobookBook) => {
      const opts = {
        title: book.title,
        artist: book.author,
        album: book.title,
        artworkUrl: book.coverUrl,
      };
      const envs = book.tracks.map((hit) => audiobookHitToEnvelope(hit, opts));
      // Device-library books resume from the same store as catalog books.
      const bookKey = audiobookBookKeyFromEnvelopeId(envs[0]?.envelopeId);
      const saved = bookKey ? getAudiobookProgress(bookKey) : null;
      const resume =
        saved && saved.chapterIndex < envs.length
          ? { startIndex: saved.chapterIndex, startSeconds: saved.offsetSeconds }
          : undefined;
      if (onPlayAlbum && envs.length > 1) onPlayAlbum(envs, false, resume);
      else if (envs[0]) onPlay(envs[0]);
    },
    [onPlay, onPlayAlbum],
  );

  const playChapter = useCallback(
    (book: AudiobookBook, index: number) => {
      const hit = book.tracks[index];
      if (!hit) return;
      onPlay(
        audiobookHitToEnvelope(hit, {
          title: hit.chapterLabel,
          artist: book.author,
          album: book.title,
          artworkUrl: book.coverUrl,
        }),
      );
    },
    [onPlay],
  );

  const runEnrichment = useCallback(
    async (grouped: AudiobookBook[]) => {
      if (grouped.length === 0) {
        setBooks([]);
        setPhase('ready');
        return;
      }
      setPhase('enriching');
      setEnrichDone(0);
      setEnrichTotal(grouped.length);
      // Show local labels immediately, then fill covers as lookups return.
      setBooks(grouped);

      const metaByKey = await enrichAudiobookList(
        grouped.map((b) => ({ key: b.key, title: b.title, author: b.author })),
        (done, total) => {
          setEnrichDone(done);
          setEnrichTotal(total);
        },
      );

      setBooks(
        grouped.map((book) =>
          applyAudiobookEnrichment(
            book,
            metaByKey.get(book.key) as AudiobookMetaEnrichment | undefined,
          ),
        ),
      );
      setPhase('ready');
    },
    [],
  );

  const runScan = useCallback(async () => {
    if (!isDeviceMusicScanAvailable()) {
      setPhase('error');
      setError(t('audiobooks.androidOnly'));
      return;
    }

    setError(null);
    setSelectedKey(null);

    const already = await checkDeviceMusicScanPermission();
    if (!already) {
      const granted = await requestDeviceMusicScanPermission();
      if (!granted) {
        setPhase('permission');
        setError(t('audiobooks.permissionDenied'));
        return;
      }
    }

    setPhase('scanning');
    setProgress(null);
    try {
      const raw = await scanDeviceAudiobooks((p) => setProgress(p));
      const filtered = filterAudiobookScanHits(raw);
      const grouped = groupAudiobookHits(filtered);
      await runEnrichment(grouped);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : t('audiobooks.scanFailed');
      if (isPermissionError(message)) {
        setPhase('permission');
        setError(t('audiobooks.permissionDenied'));
      } else {
        setPhase('error');
        setError(message || t('audiobooks.scanFailed'));
      }
    } finally {
      setProgress(null);
    }
  }, [runEnrichment, t]);

  useEffect(() => {
    if (autoStartedRef.current) return;
    if (!isDeviceMusicScanAvailable()) return;
    autoStartedRef.current = true;
    void (async () => {
      const granted = await checkDeviceMusicScanPermission();
      if (!granted) {
        setPhase('permission');
        setError(t('audiobooks.permissionDenied'));
        return;
      }
      void runScan();
    })();
  }, [runScan, t]);

  useEffect(() => {
    if (!drillBackRef) return;
    drillBackRef.current = () => {
      if (tab === 'discover' && discoverDrillBackRef.current?.()) {
        return true;
      }
      if (selectedKey) {
        setSelectedKey(null);
        return true;
      }
      return false;
    };
    return () => {
      drillBackRef.current = null;
    };
  }, [drillBackRef, selectedKey, tab]);

  if (selected) {
    const art = proxiedArtworkUrl(selected.coverUrl);
    return (
      <div className="locker-page podcasts-view audiobooks-view reading-room">
        <button
          type="button"
          className="podcasts-show-detail-back touch-manipulation mb-3"
          onClick={() => setSelectedKey(null)}
        >
          <ArrowLeft className="w-4 h-4" aria-hidden />
          {t('audiobooks.backToLibrary')}
        </button>

        <section className="podcasts-library-show-detail audiobooks-book-detail">
          <header className="podcasts-show-detail-head">
            <div className="podcasts-show-detail-art">
              {art ? (
                <img src={art} alt="" className="w-full h-full object-cover" />
              ) : (
                <div
                  className="w-full h-full"
                  style={{ background: seedGradient(selected.title) }}
                />
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="podcasts-show-detail-title">{selected.title}</h2>
              <p className="podcasts-show-detail-author">{selected.author}</p>
              <p className="font-mono text-[10px] text-[var(--text-dim)] mt-1">
                {t('audiobooks.chaptersCount', { count: selected.tracks.length })}
                {selected.durationSeconds > 0
                  ? ` · ${formatTime(selected.durationSeconds)}`
                  : ''}
              </p>
              <div className="podcasts-show-detail-actions mt-3">
                <button
                  type="button"
                  className="btn-accent touch-manipulation h-10 px-4 rounded-lg font-mono text-[10px] uppercase tracking-wider inline-flex items-center gap-2"
                  onClick={() => playBook(selected)}
                  aria-label={t('audiobooks.playAlbum', { title: selected.title })}
                >
                  {/* Short visible label. Interpolating the full title made long book names
                      overflow the button and overlap the text around it. */}
                  <Play className="w-3.5 h-3.5 shrink-0" />
                  {t('audiobooks.playBook')}
                </button>
              </div>
            </div>
          </header>

          {bookDescription ? (
            <section className="audiobooks-book-about" aria-label={t('audiobooks.aboutLabel')}>
              <p className="podcasts-show-detail-episodes-label">
                {t('audiobooks.aboutLabel')}
              </p>
              <p className="audiobooks-book-about-text">{bookDescription}</p>
            </section>
          ) : null}

          {/*
            A single-file audiobook has no per-file chapter rows to list, because there is only one
            file — but an M4B carries its chapter table inside it. Without this a five-hour book is
            one unnavigable block. Multi-file books already list their chapters below, so this only
            appears where the file list cannot say anything.

            Seeking reuses onPlayAlbum's existing resume offset rather than adding a prop: embedded
            chapters are positions inside one file, so the track never changes — only the offset.
          */}
          {selected.tracks.length === 1 && selected.tracks[0] ? (
            <EmbeddedChapterList
              entryId={selected.tracks[0].id}
              positionSeconds={
                // Only when this very file is the one playing — the highlight is a claim about the
                // playhead, and any other book's clock would put it on an arbitrary chapter.
                activeEnvelopeId ===
                `${AUDIOBOOK_ENVELOPE_PREFIX}${selected.tracks[0].id}`
                  ? playheadSeconds
                  : undefined
              }
              onSeek={(startSeconds) => {
                const hit = selected.tracks[0];
                if (!hit) return;
                const envelope = audiobookHitToEnvelope(hit, {
                  title: selected.title,
                  artist: selected.author,
                  album: selected.title,
                  artworkUrl: selected.coverUrl,
                });
                if (onPlayAlbum) {
                  onPlayAlbum([envelope], false, { startIndex: 0, startSeconds });
                } else {
                  onPlay(envelope);
                }
              }}
              label={t('audiobooks.chaptersLabel')}
            />
          ) : null}

          <p className="podcasts-show-detail-episodes-label mt-4">
            {t('audiobooks.chaptersLabel')}
          </p>
          <ul className="podcasts-episode-list divide-y divide-[var(--border)]">
            {selected.tracks.map((chapter, index) => (
              <li key={chapter.id} className="podcasts-show-episode-row">
                <button
                  type="button"
                  className="podcasts-show-episode-copy touch-manipulation text-left w-full py-3"
                  onClick={() => playChapter(selected, index)}
                  aria-label={t('audiobooks.playChapter', {
                    title: chapter.chapterLabel,
                  })}
                >
                  <p className="podcasts-show-episode-title">{chapter.chapterLabel}</p>
                  <p className="podcasts-show-episode-meta">
                    {chapter.durationMs > 0
                      ? formatTime(Math.round(chapter.durationMs / 1000))
                      : selected.author}
                  </p>
                </button>
              </li>
            ))}
          </ul>

          {/*
            Reaching part 1 from part 2 was a dead end: device-scanned books carry no series
            metadata, so the only clue is the title, and nothing read it. Series comes first
            because someone on book two wants book one far more than another title by the same
            author. Hidden entirely when there is nothing real to suggest — an empty "you might
            also like" is worse than no shelf at all.
          */}
          {related.length > 0 ? (
            <section className="audiobook-related mt-6">
              <p className="podcasts-show-detail-episodes-label">
                {seriesOfSelected
                  ? t('audiobooks.moreInSeries', { series: seriesOfSelected.label })
                  : t('audiobooks.moreByAuthor', { author: selected.author })}
              </p>
              <ul className="podcasts-episode-list divide-y divide-[var(--border)]">
                {related.map((other) => {
                  const ref = parseBookSeries(other.title);
                  return (
                    <li key={other.key} className="podcasts-show-episode-row">
                      <button
                        type="button"
                        className="podcasts-show-episode-copy touch-manipulation text-left w-full py-3"
                        onClick={() => setSelectedKey(other.key)}
                      >
                        <p className="podcasts-show-episode-title">{other.title}</p>
                        <p className="podcasts-show-episode-meta">
                          {ref ? t('audiobooks.seriesBookNumber', { number: ref.index }) : other.author}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
        </section>
      </div>
    );
  }

  return (
    <div className="locker-page podcasts-view audiobooks-view reading-room">
      <header className="audiobooks-station-header flex items-start justify-between gap-3 mb-3 px-1">
        <div>
          {/* Title only. The per-tab notes here listed every provider by name — capability
              documentation that reads as noise on every visit, and that Music never needed. */}
          <h1 className="font-display text-xl font-black uppercase tracking-wider flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-accent" aria-hidden />
            {t('audiobooks.title')}
          </h1>
        </div>
        {onOpenDownloads ? (
          <button
            type="button"
            className="shell-downloads-btn audiobooks-downloads-btn touch-manipulation"
            onClick={onOpenDownloads}
            aria-label={downloadAttentionCount > 0
              ? t('download.activity.openWithCount', { count: downloadAttentionCount })
              : t('download.activity.open')}
          >
            <Download className="w-5 h-5" aria-hidden />
            {downloadAttentionCount > 0 ? (
              <span className="shell-downloads-btn-badge" aria-hidden>
                {downloadAttentionCount > 9 ? '9+' : downloadAttentionCount}
              </span>
            ) : null}
          </button>
        ) : null}
        {/* Scan/library actions live behind ⋮ rather than a permanent button pinned to the
            header — it dominated the page and left no room for other actions. */}
        {/* Magnifier beside the ⋮, matching Music's Library. Filters books already scanned off
            the device, so it is instant and needs no submit — Discover keeps its own box
            because that one fires a remote query. */}
        {tab === 'device' ? (
          <button
            type="button"
            className={`audiobooks-library-search-btn touch-manipulation${librarySearchOpen ? ' is-active' : ''}`}
            onClick={() => {
              setLibrarySearchOpen((open) => !open);
              if (librarySearchOpen) setLibraryQuery('');
            }}
            aria-label={t('audiobooks.searchPlaceholder')}
            aria-expanded={librarySearchOpen}
          >
            <Search className="w-5 h-5" />
          </button>
        ) : null}
        {tab === 'device' ? (
          <LockerMoreMenu
            open={libraryMenuOpen}
            onOpenChange={setLibraryMenuOpen}
            alwaysVisible
            align="right"
            portaled
            ariaLabel={t('audiobooks.title')}
            actions={[
              {
                id: 'scan',
                section: 'Library',
                label:
                  phase === 'scanning'
                    ? t('audiobooks.scanning')
                    : phase === 'enriching'
                      ? t('audiobooks.enriching')
                      : t('audiobooks.scan'),
                disabled: phase === 'scanning' || phase === 'enriching',
                onClick: () => void runScan(),
              },
              {
                id: 'origin-all',
                section: 'Show',
                label: `All (${books.length})`,
                active: libraryOrigin === 'all',
                onClick: () => setLibraryOrigin('all'),
              },
              {
                id: 'origin-downloaded',
                label: `Downloaded (${originCounts.downloaded})`,
                active: libraryOrigin === 'downloaded',
                onClick: () => setLibraryOrigin('downloaded'),
              },
              {
                id: 'origin-uploaded',
                label: `On device (${originCounts.uploaded})`,
                active: libraryOrigin === 'uploaded',
                onClick: () => setLibraryOrigin('uploaded'),
              },
              {
                // Acquire is an action, not a way of browsing, so it does not belong beside
                // Library and Discover as a peer tab. Music and Podcasts both get by with two.
                id: 'acquire',
                section: 'Get books',
                label: t('audiobooks.tabAcquire'),
                divider: true,
                onClick: () => setTab('acquire'),
              },
              /*
               * Importing is the other way to get a book in here, and until now the only sign of
               * it was a two-word tab. Someone holding a .docx or an EPUB looks for the action,
               * not for the shelf it lands on, so the action is listed where every other library
               * action already is.
               */
              {
                id: 'import-document',
                section: 'Read aloud',
                label: t('audiobooks.importDocumentAction'),
                divider: true,
                onClick: () => setTab('documents'),
              },
              {
                id: 'import-book',
                label: t('audiobooks.importBookAction'),
                onClick: () => setTab('ebooks'),
              },
            ]}
          />
        ) : null}
      </header>

      {tab === 'device' && librarySearchOpen ? (
        <input
          type="search"
          className="audiobooks-library-search-input"
          value={libraryQuery}
          onChange={(e) => setLibraryQuery(e.target.value)}
          placeholder={t('audiobooks.searchPlaceholder')}
          aria-label={t('audiobooks.searchPlaceholder')}
          autoFocus
        />
      ) : null}

      {/* Library first, then Discover, then Acquire — same order as the other pillars. */}
      <div className="music-segment-bar audiobooks-segment-bar" ref={mainTabListRef} role="tablist" aria-label={t('audiobooks.title')} onKeyDown={navigateAudiobookTabs}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'device'}
          tabIndex={tab === 'device' ? 0 : -1}
          className={`music-segment-tab touch-manipulation${tab === 'device' ? ' music-segment-tab--active' : ''}`}
          onClick={() => setTab('device')}
        >
          {t('audiobooks.tabDevice')}
        </button>
        {/*
          Documents is a pillar of its own, not a section inside the book library. A research
          paper has no author catalog, no cover and no chapters until narration derives them —
          putting it among audiobooks makes both lists misrepresent what they hold.
        */}
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'documents'}
          tabIndex={tab === 'documents' ? 0 : -1}
          className={`music-segment-tab touch-manipulation${tab === 'documents' ? ' music-segment-tab--active' : ''}`}
          onClick={() => setTab('documents')}
        >
          {t('audiobooks.tabDocuments')}
        </button>
        {/* Uploaded ebooks: real chapters from the spine, so a shelf of its own again. */}
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'ebooks'}
          tabIndex={tab === 'ebooks' ? 0 : -1}
          className={`music-segment-tab touch-manipulation${tab === 'ebooks' ? ' music-segment-tab--active' : ''}`}
          onClick={() => setTab('ebooks')}
        >
          {t('audiobooks.tabEbooks')}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'discover'}
          tabIndex={tab === 'discover' ? 0 : -1}
          className={`music-segment-tab touch-manipulation${tab === 'discover' ? ' music-segment-tab--active' : ''}`}
          onClick={() => setTab('discover')}
        >
          {t('audiobooks.tabDiscover')}
        </button>
        {/* Acquire lives in the ⋮ now — see the menu above. Kept as a tab only while it is the
            active view, so the tab strip still reflects where you are. */}
        {tab === 'acquire' ? (
          <button
            type="button"
            role="tab"
            aria-selected
            tabIndex={0}
            className="podcasts-tab podcasts-tab--active audiobooks-segment-acquire touch-manipulation"
            onClick={() => {
              mainTabListRef.current?.querySelector<HTMLButtonElement>('[role="tab"]')?.focus();
              setTab('device');
            }}
          >
            <Magnet className="w-3.5 h-3.5" aria-hidden />
            {t('audiobooks.tabAcquire')}
          </button>
        ) : null}
      </div>

      {tab === 'discover' ? (
        <AudiobookDiscoverPanel
          onPlay={onPlay}
          onPlayAlbum={onPlayAlbum}
          onPrimePlay={onPrimePlay}
          onError={onError}
          activeEnvelopeId={catalogActiveEnvelopeId}
          drillBackRef={discoverDrillBackRef}
        />
      ) : tab === 'acquire' ? (
        <AudiobookAcquirePanel
          onOpenSettings={onOpenAcquireSettings}
          onError={onError}
          onSuccess={onSuccess}
        />
      ) : tab === 'documents' ? (
        <DocumentShelf onError={onError} />
      ) : tab === 'ebooks' ? (
        <BookShelf onError={onError} onSuccess={onSuccess} />
      ) : (
        <>
      {phase === 'scanning' && (
        <p className="font-mono text-[10px] text-[var(--text-dim)] px-1 mb-3" aria-live="polite">
          {t('audiobooks.scanProgress', {
            scanned: progress?.scanned ?? 0,
            matched: progress?.matched ?? 0,
          })}
        </p>
      )}

      {phase === 'enriching' && (
        <p className="font-mono text-[10px] text-[var(--text-dim)] px-1 mb-3" aria-live="polite">
          {t('audiobooks.enriching')} ({enrichDone}/{enrichTotal})
        </p>
      )}

      {phase === 'permission' && (
        <div className="podcasts-empty-state audiobooks-permission-state">
          <ShieldAlert className="w-8 h-8 text-accent mx-auto mb-3" aria-hidden />
          <p className="font-mono text-xs text-[var(--text-mid)] mb-2">
            {error || t('audiobooks.permissionDenied')}
          </p>
          <p className="font-mono text-[10px] text-[var(--text-dim)] mb-4 max-w-sm mx-auto">
            {t('audiobooks.permissionDeniedHint')}
          </p>
          <button
            type="button"
            className="btn-accent touch-manipulation h-11 px-4 rounded-lg font-mono text-xs uppercase tracking-wider"
            onClick={() => void runScan()}
          >
            {t('audiobooks.requestPermission')}
          </button>
        </div>
      )}

      {phase === 'error' && error && (
        <div className="podcasts-empty-state">
          <p className="font-mono text-xs text-red-400 mb-3" role="alert">
            {error}
          </p>
          <button
            type="button"
            className="btn-accent touch-manipulation h-11 px-4 rounded-lg font-mono text-xs uppercase tracking-wider"
            onClick={() => void runScan()}
          >
            {t('audiobooks.scan')}
          </button>
        </div>
      )}

      {phase === 'idle' && (
        <div className="podcasts-empty-state">
          <p className="font-mono text-xs text-[var(--text-mid)] mb-3">
            {t('audiobooks.idleHint')}
          </p>
          <button
            type="button"
            className="btn-accent touch-manipulation h-11 px-4 rounded-lg font-mono text-xs uppercase tracking-wider"
            onClick={() => void runScan()}
          >
            {t('audiobooks.scan')}
          </button>
        </div>
      )}

      {phase === 'ready' && books.length === 0 && (
        <div className="podcasts-empty-state">
          <p className="font-mono text-xs text-[var(--text-mid)]">{t('audiobooks.empty')}</p>
          {/*
            The scan only ever looks for audio. A user whose books are .docx or EPUB reads "no
            audiobooks found" as "this app cannot read my books" — the shelves that would read
            them are one tap away and said nothing here.
          */}
          <p className="font-mono text-[10px] text-[var(--text-dim)] mt-2 mb-4 max-w-sm mx-auto leading-relaxed">
            {t('audiobooks.emptyImportHint')}
          </p>
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <button
              type="button"
              className="btn-accent touch-manipulation h-11 px-4 rounded-lg font-mono text-xs uppercase tracking-wider"
              onClick={() => setTab('documents')}
            >
              {t('audiobooks.importDocumentAction')}
            </button>
            <button
              type="button"
              className="btn-accent touch-manipulation h-11 px-4 rounded-lg font-mono text-xs uppercase tracking-wider"
              onClick={() => setTab('ebooks')}
            >
              {t('audiobooks.importBookAction')}
            </button>
          </div>
        </div>
      )}


      {books.length > 0 && (phase === 'ready' || phase === 'enriching') && (
        <section className="podcasts-library-grid-section audiobooks-library-section">
          <div className="flex items-center justify-between gap-3 mb-3 px-1">
            <p className="font-mono text-[10px] uppercase tracking-widest text-accent">
              {t('audiobooks.yourBooks')}
            </p>
            <span className="podcasts-count-badge podcasts-count-badge--inline">
              {visibleBooks.length}
            </span>
          </div>

          {/* Books / Authors — format-native groupings (audiobooks have authors, not artists). */}
          <div className="music-segment-bar" role="tablist" aria-label="Group books by" onKeyDown={navigateAudiobookTabs}>
            {(
              [
                ['books', `Books ${originFiltered.length}`],
                ['authors', `Authors ${authors.length}`],
              ] as Array<['books' | 'authors', string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={libraryGroup === id}
                tabIndex={libraryGroup === id ? 0 : -1}
                data-testid={`audiobook-group-${id}`}
                className={`music-segment-tab touch-manipulation${
                  libraryGroup === id ? ' music-segment-tab--active' : ''
                }`}
                onClick={() => {
                  setLibraryGroup(id);
                  setOpenAuthor(null);
                }}
              >
                {label}
              </button>
            ))}
          </div>

          {libraryGroup === 'authors' && !openAuthor ? (
            <ul className="space-y-1" role="list">
              {authors.map((a) => (
                <li key={a.name}>
                  <button
                    type="button"
                    className="universal-search-row touch-manipulation w-full"
                    onClick={() => setOpenAuthor(a.name)}
                  >
                    <span className="universal-search-meta">
                      <span className="universal-search-title">{a.name}</span>
                      <span className="universal-search-sub">
                        {a.books.length} {a.books.length === 1 ? 'book' : 'books'}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {libraryGroup === 'authors' && openAuthor ? (
            <button
              type="button"
              className="universal-search-seeall touch-manipulation mb-2"
              onClick={() => setOpenAuthor(null)}
            >
              ← All authors · {openAuthor}
            </button>
          ) : null}

          <ul
            className={`podcasts-library-grid${
              libraryGroup === 'authors' && !openAuthor ? ' hidden' : ''
            }`}
            role="list"
          >
            {visibleBooks.map((book) => {
              const art = proxiedArtworkUrl(book.coverUrl);
              return (
                <li key={book.key}>
                  <div className="podcasts-library-tile-wrap">
                    <button
                      type="button"
                      className="podcasts-library-tile touch-manipulation"
                      onClick={() => setSelectedKey(book.key)}
                      aria-label={t('audiobooks.openBook', { title: book.title })}
                    >
                      <div className="podcasts-library-tile-art">
                        {art ? (
                          <img
                            src={art}
                            alt=""
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div
                            className="w-full h-full flex items-center justify-center"
                            style={{ background: seedGradient(book.title) }}
                          >
                            <BookOpen
                              className="w-6 h-6 text-white/70"
                              aria-hidden
                            />
                          </div>
                        )}
                        {book.tracks.length > 1 ? (
                          <span className="podcasts-library-tile-badge font-mono tabular-nums">
                            {book.tracks.length > 99 ? '99+' : book.tracks.length}
                          </span>
                        ) : null}
                      </div>
                      <p className="podcasts-library-tile-title">{book.title}</p>
                      <p className="podcasts-library-tile-meta line-clamp-2">
                        {book.author}
                      </p>
                      <p className="podcasts-library-tile-count font-mono text-[9px] uppercase text-[var(--text-dim)]">
                        {t('audiobooks.chaptersCount', {
                          count: book.tracks.length,
                        })}
                        {book.durationSeconds > 0
                          ? ` · ${formatTime(book.durationSeconds)}`
                          : ''}
                      </p>
                    </button>
                    <button
                      type="button"
                      className="audiobooks-tile-play touch-manipulation"
                      aria-label={t('audiobooks.playAlbum', { title: book.title })}
                      onClick={(e) => {
                        e.stopPropagation();
                        playBook(book);
                      }}
                    >
                      <Play className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

        </>
      )}
    </div>
  );
}
