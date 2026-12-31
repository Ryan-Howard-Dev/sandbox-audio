import '../components/podcasts/PodcastGlass.css';
import React, { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import {
  Download,
  Loader2,
  Play,
  Podcast,
  Search,
} from 'lucide-react';
import type { MediaEnvelope } from '../sandboxLayer1';
import { fetchPodcastFeed } from '../podcastRss';
import { selectNewPodcastEpisodes } from '../podcastNewEpisodes';
import {
  fetchPodcastMirrorStatus,
  requestPodcastMirrorPull,
  syncPodcastSubscriptionsToMirror,
  type PodcastMirrorStatus,
} from '../podcastMirrorSync';
import {
  fetchPodcastTranscriptStatus,
  type PodcastTranscriptStatus,
} from '../podcastTranscriptSearch';
import {
  findNextUnplayedEpisode,
  getUnplayedCountsByFeed,
  isEpisodeUnplayed,
  loadEpisodesForFeed,
  loadAllEpisodes,
  loadSubscriptions,
  MAX_EPISODES_PERSISTED_PER_FEED,
  removeSubscription,
  saveEpisodesForFeed,
  subscribePodcasts,
  updateSubscriptionMeta,
  type PodcastEpisode,
  type PodcastSubscription,
} from '../podcastStorage';
import { onPodcastEpisodesUpdated } from '../podcastEpisodeSync';
import { markPodcastEpisodesSeen } from '../podcastEpisodeNotifications';
import {
  loadPodcastNotifEnabled,
  PODCAST_SETTINGS_CHANGE_EVENT,
  savePodcastNotifEnabled,
} from '../podcastSettings';
import LockerMoreMenu, { type LockerMenuAction } from '../components/LockerMoreMenu';
import NotificationBellButton from '../components/NotificationBellButton';
import { syncPodcastRulesToTier34 } from '../podcastRulesSync';
import {
  loadOfflinePodcastEpisodes,
  type OfflinePodcastEpisode,
} from '../podcastOfflineEpisodes';
import { episodeEnvelope } from '../podcastSearch';
import { loadStreamCacheEnabled } from '../sandboxSettings';
import { detectTVPlatform } from '../tvDetection';
import {
  isEnvelopeStreamCached,
  subscribeStreamCache,
  warmStreamCacheIndex,
} from '../streamCache';

import PodcastDiscoverPanel from '../components/podcasts/PodcastDiscoverPanel';
import PodcastManualSubscribeSection from '../components/podcasts/PodcastManualSubscribeSection';
import PodcastLibraryShowGrid from '../components/podcasts/PodcastLibraryShowGrid';
import PodcastLibraryShowDetail from '../components/podcasts/PodcastLibraryShowDetail';
import PodcastEpisodeRow from '../components/podcasts/PodcastEpisodeRow';

/** On TV, move focus within the podcast section strip before the global drawer
 * sees ArrowLeft. At the left edge, leave the event to the drawer; at the
 * right edge, leave it to the platform. OK/click alone activates a section. */
function navigatePodcastSections(event: React.KeyboardEvent<HTMLElement>): void {
  if (!detectTVPlatform() || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const direction = event.key === 'ArrowLeft' || event.keyCode === 37 ? -1
    : event.key === 'ArrowRight' || event.keyCode === 39 ? 1 : 0;
  if (!direction) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll(':scope > button:not(:disabled)') as NodeListOf<HTMLButtonElement>);
  const current = buttons.indexOf(event.target as HTMLButtonElement);
  if (current < 0) return;
  const target = buttons[current + direction];
  if (!target) return;
  event.preventDefault();
  event.stopPropagation();
  target.focus();
}

function deferPodcastPrefSave(save: (value: boolean) => void, value: boolean): void {
  queueMicrotask(() => save(value));
}

const EPISODE_PAGE_SIZE = 40;

export type PodcastEpisodeFilter = 'all' | 'unplayed' | 'downloaded';

export interface PodcastsViewProps {
  activeEnvelopeId: string | null;
  onPlay: (env: MediaEnvelope) => void;
  /** touchstart — prime native gesture + optimistic mini player before async resolve */
  onPrimePlay?: (env: MediaEnvelope) => void;
  onAddToQueue?: (env: MediaEnvelope) => void;
  onQueueShowUnplayed?: (feedId: string) => void;
  drillBackRef?: React.MutableRefObject<(() => boolean) | null>;
  /** Unseen new-episode count from followed shows (mobile bell). */
  episodeNotifCount?: number;
}

export default function PodcastsView({
  activeEnvelopeId,
  onPlay,
  onPrimePlay,
  onAddToQueue,
  onQueueShowUnplayed,
  drillBackRef,
  episodeNotifCount = 0,
}: PodcastsViewProps) {
  // Opens on the user's own shows (Library), like Music and Audiobooks — Discover is a
  // deliberate step out, not the landing page for a pillar you already own content in.
  /*
   * Library is the right landing tab once you follow anything — the recurring job is "what's
   * new in my shows", and Discover costs a network round trip that is useless offline. With
   * zero subscriptions there is nothing to land on, so Discover is the only useful screen.
   * Read synchronously so the first paint is already correct rather than switching under you.
   */
  const [tab, setTab] = useState<'discover' | 'library'>(() =>
    loadSubscriptions().length === 0 ? 'discover' : 'library',
  );
  const [libraryMounted, setLibraryMounted] = useState(true);
  const [tabPending, startTabTransition] = useTransition();
  const [libraryView, setLibraryView] = useState<'shows' | 'downloaded'>('shows');
  const [librarySearchOpen, setLibrarySearchOpen] = useState(false);
  const [libraryQuery, setLibraryQuery] = useState('');
  const cacheEnabled = loadStreamCacheEnabled();
  const observedCacheEnabled = useRef(cacheEnabled);
  const [offlineEpisodes, setOfflineEpisodes] = useState<OfflinePodcastEpisode[]>(
    loadOfflinePodcastEpisodes,
  );
  const [subscriptions, setSubscriptions] = useState(loadSubscriptions);
  const [openFeedId, setOpenFeedId] = useState<string | null>(null);
  const [freshFeedEpisodes, setFreshFeedEpisodes] = useState<{ feedId: string; episodes: PodcastEpisode[] } | null>(null);
  const [refreshingFeedIds, setRefreshingFeedIds] = useState<Set<string>>(new Set());
  const refreshInFlight = useRef(new Set<string>());
  const selectedFeedRef = useRef<string | null>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const focusReturnFeed = useRef<string | null>(null);
  const mirrorStatusGeneration = useRef(0);
  const [error, setError] = useState('');
  const [notifEnabled, setNotifEnabled] = useState(loadPodcastNotifEnabled);
  const [pageMenuOpen, setPageMenuOpen] = useState(false);
  const [episodeFilter, setEpisodeFilter] = useState<PodcastEpisodeFilter>('all');
  const [playbackTick, setPlaybackTick] = useState(0);
  const [mirrorStatus, setMirrorStatus] = useState<PodcastMirrorStatus | null>(null);
  const [transcriptStatus, setTranscriptStatus] = useState<PodcastTranscriptStatus | null>(null);
  const [mirrorPulling, setMirrorPulling] = useState(false);
  const [episodeLimit, setEpisodeLimit] = useState(EPISODE_PAGE_SIZE);

  useEffect(() => {
    const onSettingsChange = () => setNotifEnabled(loadPodcastNotifEnabled());
    window.addEventListener(PODCAST_SETTINGS_CHANGE_EVENT, onSettingsChange);
    return () => window.removeEventListener(PODCAST_SETTINGS_CHANGE_EVENT, onSettingsChange);
  }, []);

  const pageMenuActions = useMemo((): LockerMenuAction[] => {
    return [
      {
        id: 'podcast-episode-alerts',
        section: 'Notifications',
        label: 'New episode alerts',
        active: notifEnabled,
        subtitle: notifEnabled
          ? 'On — notify when subscribed shows publish'
          : 'Off — tap to enable',
        onClick: () => {
          const next = !notifEnabled;
          setNotifEnabled(next);
          deferPodcastPrefSave(savePodcastNotifEnabled, next);
        },
      },
    ];
  }, [notifEnabled]);

  const selectTab = useCallback((next: 'discover' | 'library') => {
    startTabTransition(() => {
      setTab(next);
      if (next === 'library') {
        setLibraryMounted(true);
      } else {
        setLibraryMounted(false);
        selectedFeedRef.current = null;
        setOpenFeedId(null);
      }
      setError('');
    });
  }, []);

  const goToDownloaded = useCallback(() => {
    startTabTransition(() => {
      setTab('library');
      setLibraryMounted(true);
      setLibraryView('downloaded');
      selectedFeedRef.current = null;
      setOpenFeedId(null);
      setEpisodeFilter('all');
      setError('');
    });
  }, []);

  const focusEpisodeNotifs = useCallback(() => {
    startTabTransition(() => {
      setTab('library');
      setLibraryMounted(true);
      setLibraryView('shows');
      selectedFeedRef.current = null;
      setOpenFeedId(null);
      setEpisodeFilter('unplayed');
      setError('');
    });
  }, []);

  const refreshMirrorStatus = useCallback(async () => {
    const generation = ++mirrorStatusGeneration.current;
    const [mirror, transcripts] = await Promise.all([
      fetchPodcastMirrorStatus(),
      fetchPodcastTranscriptStatus(),
    ]);
    if (generation === mirrorStatusGeneration.current) {
      setMirrorStatus(mirror);
      setTranscriptStatus(transcripts);
    }
  }, []);

  useEffect(() => {
    if (tab !== 'library') return;
    const id = window.setTimeout(() => void refreshMirrorStatus(), 150);
    return () => {
      window.clearTimeout(id);
      ++mirrorStatusGeneration.current;
    };
  }, [tab, subscriptions.length, refreshMirrorStatus]);

  const pushMirrorSync = useCallback(async (feedId?: string) => {
    const synced = await syncPodcastSubscriptionsToMirror();
    const pulled = synced ? await requestPodcastMirrorPull(feedId) : false;
    await refreshMirrorStatus();
    return pulled;
  }, [refreshMirrorStatus]);

  const sync = useCallback(() => {
    const subs = loadSubscriptions();
    // Storage mutates the subscription array in place on add/update. Snapshot
    // the list so derived counts and episode views observe each storage event.
    setSubscriptions([...subs]);
    const selected = selectedFeedRef.current;
    if (selected && !subs.some((s) => s.id === selected)) {
      selectedFeedRef.current = null;
      setOpenFeedId(null);
    }
  }, []);

  useEffect(() => subscribePodcasts(sync), [sync]);
  useEffect(() => subscribePodcasts(() => setPlaybackTick((t) => t + 1)), []);

  const refreshOfflineEpisodes = useCallback(() => {
    setOfflineEpisodes(loadOfflinePodcastEpisodes());
  }, []);

  useEffect(() => subscribeStreamCache(refreshOfflineEpisodes), [refreshOfflineEpisodes]);

  // Enable/disable is saved as a settings event, independently of cache-index
  // membership changes. Observe only the effective enable flag: quota-only
  // changes must not rescan until the cache itself reports a committed change.
  useEffect(() => {
    const syncCachePolicy = () => {
      const enabled = loadStreamCacheEnabled();
      if (enabled === observedCacheEnabled.current) return;
      observedCacheEnabled.current = enabled;
      if (enabled) refreshOfflineEpisodes();
      else setOfflineEpisodes([]);
    };
    window.addEventListener('sandbox-settings-change', syncCachePolicy);
    syncCachePolicy();
    return () => window.removeEventListener('sandbox-settings-change', syncCachePolicy);
  }, [refreshOfflineEpisodes]);

  useEffect(() => {
    if (tab !== 'library') return;
    let cancelled = false;
    void warmStreamCacheIndex().then(() => {
      if (!cancelled) refreshOfflineEpisodes();
    }).catch(() => {
      if (!cancelled) setError('Offline library could not be read. Try reopening Podcasts.');
    });
    return () => { cancelled = true; };
  }, [tab, refreshOfflineEpisodes]);

  useEffect(() => {
    if (tab === 'library' && libraryView === 'downloaded') {
      refreshOfflineEpisodes();
    }
  }, [tab, libraryView, refreshOfflineEpisodes]);

  // Derive directly from the currently opened feed, not an async state slot
  // that can retain a previous feed for a render or a late refresh.
  const episodes = useMemo(() => {
    if (!openFeedId) return [];
    const persisted = loadEpisodesForFeed(openFeedId);
    if (freshFeedEpisodes?.feedId !== openFeedId) return persisted;
    // Keep full fetched feeds in this drill-in session, even though storage
    // intentionally persists only a bounded recent subset. Merge persisted
    // chapter/metadata updates with the transient remainder by episode ID.
    const persistedById = new Map(persisted.map((episode) => [episode.id, episode]));
    const freshIds = new Set(freshFeedEpisodes.episodes.map((episode) => episode.id));
    return [
      ...persisted.filter((episode) => !freshIds.has(episode.id)),
      ...freshFeedEpisodes.episodes.map((episode) => persistedById.get(episode.id) ?? episode),
    ];
  }, [openFeedId, subscriptions, freshFeedEpisodes]);

  const openFeed = useMemo(
    () => subscriptions.find((s) => s.id === openFeedId) ?? null,
    [subscriptions, openFeedId],
  );

  const episodeCountByFeed = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const sub of subscriptions) {
      counts[sub.id] = loadEpisodesForFeed(sub.id).length;
    }
    return counts;
  }, [subscriptions]);

  useEffect(() => {
    setEpisodeLimit(EPISODE_PAGE_SIZE);
  }, [openFeedId, episodeFilter]);

  const unplayedByFeed = useMemo(() => {
    void playbackTick;
    return getUnplayedCountsByFeed();
  }, [subscriptions, playbackTick]);

  const visibleSubscriptions = useMemo(() => {
    const q = libraryQuery.trim().toLowerCase();
    if (!q) return subscriptions;
    return subscriptions.filter(
      (sub) =>
        sub.title?.toLowerCase().includes(q) || sub.author?.toLowerCase().includes(q),
    );
  }, [subscriptions, libraryQuery]);

  // Recomputed on playbackTick so an episode leaves the strip as soon as it is played.
  const newEpisodes = useMemo(() => {
    void playbackTick;
    if (subscriptions.length === 0) return [];
    return selectNewPodcastEpisodes(loadAllEpisodes(), subscriptions, {
      isUnplayed: isEpisodeUnplayed,
    });
  }, [subscriptions, playbackTick]);

  // The badge and Downloaded filter describe the same cache snapshot. Do not
  // rescan the entire show when the filter/pagination or played-state changes.
  // Cache notifications refresh offlineEpisodes; read the enabled policy too
  // so a settings change is observed on the next render.
  const downloadedEpisodes = useMemo(() => {
    if (!openFeed || !cacheEnabled) return [];
    return episodes.filter((ep) =>
      isEnvelopeStreamCached(episodeEnvelope(ep, openFeed.title, openFeed.artworkUrl)),
    );
  }, [episodes, openFeed, offlineEpisodes, cacheEnabled]);
  const downloadedCount = downloadedEpisodes.length;

  const offlineEpisodeCount = offlineEpisodes.length;

  const unplayedCount = useMemo(() => {
    if (!openFeedId) return 0;
    return unplayedByFeed[openFeedId] ?? 0;
  }, [openFeedId, unplayedByFeed]);

  const visibleEpisodes = useMemo(() => {
    void playbackTick;
    if (episodeFilter === 'all') return episodes;
    if (episodeFilter === 'downloaded') return downloadedEpisodes;
    return episodes.filter((ep) => isEpisodeUnplayed(ep.id));
  }, [episodes, episodeFilter, playbackTick, downloadedEpisodes]);

  const pagedVisibleEpisodes = useMemo(
    () => visibleEpisodes.slice(0, episodeLimit),
    [visibleEpisodes, episodeLimit],
  );

  const handlePlayNextUnplayed = useCallback(() => {
    if (!openFeed) return;
    const next = findNextUnplayedEpisode(openFeed.id, episodes);
    if (!next) {
      setError('No unplayed episodes in this show.');
      return;
    }
    setError('');
    onPlay(episodeEnvelope(next, openFeed.title, openFeed.artworkUrl));
  }, [openFeed, episodes, onPlay]);

  useEffect(() => {
    if (tab !== 'library' && tab !== 'discover') return;
    const run = () => markPodcastEpisodesSeen();
    const idle =
      typeof requestIdleCallback !== 'undefined'
        ? requestIdleCallback(run, { timeout: 2000 })
        : window.setTimeout(run, 300);
    return () => {
      if (typeof cancelIdleCallback !== 'undefined' && typeof idle === 'number') {
        cancelIdleCallback(idle);
      } else {
        window.clearTimeout(idle as number);
      }
    };
  }, [tab]);

  const refreshFeed = useCallback(async (feed: PodcastSubscription) => {
    if (refreshInFlight.current.has(feed.id)) return;
    refreshInFlight.current.add(feed.id);
    setRefreshingFeedIds(new Set(refreshInFlight.current));
    if (selectedFeedRef.current === feed.id) setError('');
    try {
      const parsed = await fetchPodcastFeed(feed.feedUrl);
      // Unsubscribing while a network request is pending must not recreate
      // orphan episodes or overwrite another show's visible list.
      if (!loadSubscriptions().some((sub) => sub.id === feed.id)) return;
      updateSubscriptionMeta(feed.id, {
        title: parsed.subscription.title,
        description: parsed.subscription.description,
        artworkUrl: parsed.subscription.artworkUrl,
        source: parsed.subscription.source,
        lastFetchedAt: Date.now(),
      });
      saveEpisodesForFeed(feed.id, parsed.episodes);
      onPodcastEpisodesUpdated(feed.id, parsed.episodes);
      sync();
      if (selectedFeedRef.current === feed.id) {
        setFreshFeedEpisodes(parsed.episodes.length > MAX_EPISODES_PERSISTED_PER_FEED
          ? { feedId: feed.id, episodes: parsed.episodes }
          : null);
      }
      void pushMirrorSync(feed.id).catch(() => { /* optional background LAN mirror */ });
    } catch (e) {
      if (selectedFeedRef.current === feed.id) {
        setError(e instanceof Error ? e.message : 'Failed to refresh feed');
      }
    } finally {
      refreshInFlight.current.delete(feed.id);
      setRefreshingFeedIds(new Set(refreshInFlight.current));
    }
  }, [sync, pushMirrorSync]);

  const handleManualSubscribed = useCallback(
    (feedId: string) => {
      sync();
      selectedFeedRef.current = feedId;
      setOpenFeedId(feedId);
      setLibraryView('shows');
      setError('');
      selectTab('library');
    },
    [sync, selectTab],
  );

  const openShow = useCallback((feedId: string) => {
    focusReturnFeed.current = feedId;
    setFreshFeedEpisodes(null);
    selectedFeedRef.current = feedId;
    setOpenFeedId(feedId);
    setEpisodeFilter('unplayed');
    setError('');
  }, []);

  useEffect(() => {
    if (tab !== 'library' || libraryView !== 'shows') return;
    if (openFeedId) {
      pageRef.current?.querySelector<HTMLButtonElement>('.podcasts-show-detail-back')?.focus();
    } else if (focusReturnFeed.current) {
      const previous = focusReturnFeed.current;
      focusReturnFeed.current = null;
      const cards = Array.from<HTMLButtonElement>(pageRef.current?.querySelectorAll<HTMLButtonElement>('[data-podcast-feed-id]') ?? []);
      (cards.find((button) => button.dataset.podcastFeedId === previous)
        ?? pageRef.current?.querySelector<HTMLButtonElement>('.podcasts-tab--active'))?.focus();
    }
  }, [tab, libraryView, openFeedId]);

  const closeShow = useCallback(() => {
    setFreshFeedEpisodes(null);
    selectedFeedRef.current = null;
    setOpenFeedId(null);
    setEpisodeFilter('all');
    setError('');
  }, []);

  useEffect(() => {
    const onDrill = (event: Event) => {
      const phase = (event as CustomEvent<{ phase?: string }>).detail?.phase;
      if (phase === 'open-first-show') {
        selectTab('library');
        const feed = subscriptions[0];
        if (feed) openShow(feed.id);
      } else if (phase === 'downloaded-tab') {
        goToDownloaded();
      } else if (phase === 'discover-tab') {
        selectTab('discover');
      }
    };
    window.addEventListener('sandbox-e2e-podcast-drill', onDrill);
    return () => window.removeEventListener('sandbox-e2e-podcast-drill', onDrill);
  }, [subscriptions, openShow, selectTab, goToDownloaded]);

  useEffect(() => {
    if (!drillBackRef) return;
    drillBackRef.current = () => {
      if (openFeedId) {
        closeShow();
        return true;
      }
      if (tab === 'library' && libraryView === 'downloaded') {
        setLibraryView('shows');
        return true;
      }
      if (tab === 'discover') {
        selectTab('library');
        return true;
      }
      return false;
    };
    return () => {
      drillBackRef.current = null;
    };
  }, [drillBackRef, openFeedId, tab, libraryView, closeShow, selectTab]);

  const handleUnsubscribe = useCallback(
    (feedId: string) => {
      removeSubscription(feedId);
      sync();
    },
    [sync],
  );

  const toggleAutoDownload = useCallback((feed: PodcastSubscription) => {
    updateSubscriptionMeta(feed.id, {
      autoDownload: !feed.autoDownload,
      autoDownloadCount: feed.autoDownloadCount ?? 3,
    });
    sync();
    void syncPodcastRulesToTier34();
    if (!feed.autoDownload) {
      void onPodcastEpisodesUpdated(feed.id, loadEpisodesForFeed(feed.id));
    }
  }, [sync]);

  const updateShowRules = useCallback(
    (feedId: string, patch: Parameters<typeof updateSubscriptionMeta>[1]) => {
      updateSubscriptionMeta(feedId, patch);
      sync();
      void syncPodcastRulesToTier34();
      const sub = loadSubscriptions().find((s) => s.id === feedId);
      if (sub?.autoDownload) {
        void onPodcastEpisodesUpdated(feedId, loadEpisodesForFeed(feedId));
      }
    },
    [sync],
  );

  return (
    <div ref={pageRef} className="locker-page podcasts-view">
      <header className="page-header-row mb-0">
        <div className="min-w-0 flex items-start justify-between gap-3">
          <div className="min-w-0">
            {/* No eyebrow. "Global discovery" labelled the page for nobody — the tabs below
                already say what this is, and Music has no equivalent. */}
            <h1 className="font-display text-[1.75rem] font-bold tracking-tight leading-none text-[var(--text)]">
              Podcasts
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <NotificationBellButton
                count={episodeNotifCount}
                onClick={focusEpisodeNotifs}
                ariaLabel={`${episodeNotifCount} new podcast episodes`}
              />
            <LockerMoreMenu
          open={pageMenuOpen}
          onOpenChange={setPageMenuOpen}
          actions={pageMenuActions}
          ariaLabel="Podcast options"
          alwaysVisible
          align="right"
          portaled
          panelClassName="podcasts-page-more-menu sandbox-menu-panel-sections"
        />
          </div>
        </div>
      </header>

      <div className="podcasts-station-toolbar">
        <div className="podcasts-tabs-row">
        {/* Library first, then Discover — same spine as Music and Audiobooks. */}
        <nav className="podcasts-tabs" aria-label="Podcast sections" onKeyDown={navigatePodcastSections}>
          <button
            type="button"
            className={`podcasts-tab touch-manipulation${tab === 'library' && libraryView === 'shows' ? ' podcasts-tab--active' : ''}${tabPending && tab === 'library' ? ' podcasts-tab--pending' : ''}`}
            aria-current={tab === 'library' && libraryView === 'shows' ? 'page' : undefined}
            onClick={() => {
              selectTab('library');
              setLibraryView('shows');
              selectedFeedRef.current = null;
              setOpenFeedId(null);
            }}
          >
            Library{subscriptions.length > 0 ? ` (${subscriptions.length})` : ''}
          </button>
          <button
            type="button"
            className={`podcasts-tab touch-manipulation${tab === 'discover' ? ' podcasts-tab--active' : ''}`}
            aria-current={tab === 'discover' ? 'page' : undefined}
            onClick={() => selectTab('discover')}
          >
            Discover
          </button>
          <button
            type="button"
            className={`podcasts-tab podcasts-tab--downloaded touch-manipulation${tab === 'library' && libraryView === 'downloaded' ? ' podcasts-tab--active' : ''}`}
            onClick={goToDownloaded}
            aria-current={tab === 'library' && libraryView === 'downloaded' ? 'page' : undefined}
            aria-label={`Downloaded episodes${offlineEpisodeCount > 0 ? `, ${offlineEpisodeCount}` : ''}`}
          >
            <Download className="w-3.5 h-3.5 shrink-0" aria-hidden />
            {/* "Downloaded", not "Offline": this is a filter over the library (libraryView),
                not a third section, and Music already calls that state downloaded. */}
            <span className="podcasts-tab-label" aria-hidden>Downloaded</span>
            <span
              className={`podcasts-count-badge${offlineEpisodeCount === 0 ? ' podcasts-count-badge--empty' : ''}`}
              aria-hidden
            >
              {offlineEpisodeCount}
            </span>
          </button>
        </nav>
        {/* Magnifier, matching Music's Library. This filters shows already on the device, so
            it is instant and needs no submit — unlike Discover's box, which fires a remote
            query and keeps its field. Same icon, different job, deliberately. */}
        {tab === 'library' ? (
          <button
            type="button"
            className={`podcasts-library-search-btn touch-manipulation${librarySearchOpen ? ' is-active' : ''}`}
            onClick={() => {
              setLibrarySearchOpen((open) => !open);
              if (librarySearchOpen) setLibraryQuery('');
            }}
            aria-label="Search your shows"
            aria-expanded={librarySearchOpen}
          >
            <Search className="w-4 h-4" />
          </button>
        ) : null}
        </div>
        {tab === 'library' && librarySearchOpen ? (
          <input
            type="search"
            className="podcasts-library-search-input"
            value={libraryQuery}
            onChange={(e) => setLibraryQuery(e.target.value)}
            placeholder="Search your shows"
            aria-label="Search your shows"
            autoFocus
          />
        ) : null}
      </div>

      {tab === 'discover' ? (
        <>
          {error ? (
            <p role="alert" className="mt-3 font-mono text-[10px] text-red-400 uppercase">{error}</p>
          ) : null}
          <PodcastDiscoverPanel
            onPlay={onPlay}
            onPrimePlay={onPrimePlay}
            onAddToQueue={onAddToQueue}
            onSubscribed={sync}
            onError={setError}
            activeEnvelopeId={activeEnvelopeId}
          />
          <PodcastManualSubscribeSection
            onSubscribed={handleManualSubscribed}
            onError={setError}
          />
        </>
      ) : null}

      {tab === 'library' && !libraryMounted ? (
        <div className="podcasts-library-loading" aria-busy="true" aria-label="Loading Library">
          <Loader2 className="w-6 h-6 animate-spin text-accent mx-auto mt-8" />
        </div>
      ) : null}

      {tab === 'library' && libraryMounted ? (
        <>
      {mirrorStatus?.enabled && subscriptions.length > 0 ? (
        <div className="podcasts-mirror-banner font-mono text-[10px] text-[var(--text-dim)] flex flex-wrap items-center gap-3 mb-3 px-1">
          <span role="status" aria-live="polite">
            LAN feed mirror: {mirrorStatus.mirroredEpisodeCount} episode
            {mirrorStatus.mirroredEpisodeCount === 1 ? '' : 's'} on NAS
            {mirrorStatus.pendingEpisodeCount > 0
              ? ` · ${mirrorStatus.pendingEpisodeCount} pending`
              : ''}
            {' · '}
            {!transcriptStatus ? 'Transcript status unavailable'
              : !transcriptStatus.enabled ? 'Transcription off'
              : !transcriptStatus.whisperAvailable ? 'Transcription engine unavailable'
              : `${transcriptStatus.transcriptCount} transcribed`}
            {transcriptStatus && transcriptStatus.pendingCount > 0
              ? ` · ${transcriptStatus.pendingCount} transcription pending` : ''}
            {transcriptStatus && transcriptStatus.failedCount > 0
              ? ` · ${transcriptStatus.failedCount} transcription failed` : ''}
          </span>
          <button
            type="button"
            className="podcasts-mirror-pull touch-manipulation uppercase tracking-wider text-accent"
            disabled={mirrorPulling}
            onClick={() => {
              setMirrorPulling(true);
              setError('');
              void pushMirrorSync()
                .then((ok) => { if (!ok) setError('Mirror pull failed. Check the Sandbox Server connection.'); })
                .catch(() => setError('Mirror pull failed. Check the Sandbox Server connection.'))
                .finally(() => setMirrorPulling(false));
            }}
          >
            {mirrorPulling ? 'Pulling…' : 'Pull now'}
          </button>
        </div>
      ) : null}
      {libraryView === 'downloaded' ? (
        <section className="podcasts-downloaded pt-4" aria-label="Downloaded episodes">
          <header className="podcasts-downloaded-header mb-4">
            <p className="font-mono text-[10px] uppercase tracking-widest text-accent inline-flex items-center gap-2">
              <Download className="w-3.5 h-3.5" aria-hidden />
              Downloaded
              <span className="podcasts-count-badge podcasts-count-badge--inline">
                {offlineEpisodeCount}
              </span>
            </p>
            <p className="font-mono text-[9px] text-[var(--text-dim)] mt-1 max-w-lg">
              All episodes saved on this device for offline listening. They stay in Podcasts — not
              in Locker.
            </p>
          </header>
          {error ? (
            <p role="alert" className="mb-4 font-mono text-[10px] text-red-400 uppercase">{error}</p>
          ) : null}
          {offlineEpisodes.length === 0 ? (
            <div className="podcasts-empty-state podcasts-empty-state--compact">
              <p className="font-mono text-xs text-[var(--text-dim)]">
                No offline episodes yet. Open a show and tap Save offline on any episode.
              </p>
            </div>
          ) : (
            <ul className="podcasts-episode-list divide-y divide-[var(--border)]">
              {offlineEpisodes.map(({ episode, feedTitle, feedArtworkUrl }) => (
                <li key={`${episode.feedId}:${episode.id}`}>
                  <PodcastEpisodeRow
                    episode={episode}
                    feedTitle={feedTitle}
                    feedArtworkUrl={feedArtworkUrl}
                    activeEnvelopeId={activeEnvelopeId}
                    onPlay={onPlay}
                    onPrimePlay={onPrimePlay}
                    onAddToQueue={onAddToQueue}
                    onError={setError}
                    onOfflineChange={refreshOfflineEpisodes}
                    variant="library"
                  />
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : (
        <>
          {error ? (
            <p role="alert" className="mt-3 font-mono text-[10px] text-red-400 uppercase">{error}</p>
          ) : null}

          {subscriptions.length === 0 ? (
            <div className="podcasts-empty-state">
              <Podcast className="w-10 h-10 mx-auto mb-3 text-accent opacity-40" />
              <p className="font-mono text-xs text-[var(--text-dim)] max-w-md mx-auto mb-4">
                Search millions of shows in Discover, then they appear here.
              </p>
              <button
                type="button"
                className="inline-flex items-center gap-2 h-10 px-5 rounded-lg btn-accent font-mono text-[10px] font-bold uppercase touch-manipulation"
                onClick={() => selectTab('discover')}
              >
                <Search className="w-4 h-4" />
                Discover podcasts
              </button>
            </div>
          ) : openFeed && openFeedId ? (
            <PodcastLibraryShowDetail
              feed={openFeed}
              episodes={episodes}
              visibleEpisodes={visibleEpisodes}
              pagedVisibleEpisodes={pagedVisibleEpisodes}
              episodeFilter={episodeFilter}
              unplayedCount={unplayedCount}
              downloadedCount={downloadedCount}
              refreshing={refreshingFeedIds.has(openFeed.id)}
              activeEnvelopeId={activeEnvelopeId}
              onBack={closeShow}
              onPlay={onPlay}
              onPrimePlay={onPrimePlay}
              onAddToQueue={onAddToQueue}
              onError={setError}
              onOfflineChange={refreshOfflineEpisodes}
              onEpisodeFilterChange={setEpisodeFilter}
              onPlayNextUnplayed={handlePlayNextUnplayed}
              onQueueShowUnplayed={onQueueShowUnplayed}
              onRefresh={() => void refreshFeed(openFeed)}
              onShowMore={() => setEpisodeLimit((n) => n + EPISODE_PAGE_SIZE)}
              hasMoreEpisodes={visibleEpisodes.length > pagedVisibleEpisodes.length}
              remainingEpisodeCount={visibleEpisodes.length - pagedVisibleEpisodes.length}
              onToggleAutoDownload={toggleAutoDownload}
              onUpdateShowRules={updateShowRules}
            />
          ) : (
            <div className="podcasts-content pt-4">
              {/* New episodes before the show grid: the grid alone made the landing tab look
                  static even when episodes had arrived, since counts sat on tiles you had to
                  open. Episodes are what's perishable here. */}
              {newEpisodes.length > 0 ? (
                <section className="podcasts-new-episodes" aria-label="New episodes">
                  <h2 className="podcasts-section-title">New episodes</h2>
                  <ul className="podcasts-new-episodes-list">
                    {newEpisodes.map(({ episode, showTitle, showArtworkUrl }) => (
                      <li key={`${episode.feedId}:${episode.id}`}>
                        <button
                          type="button"
                          className="podcasts-new-episode touch-manipulation"
                          onClick={() =>
                            void onPlay(episodeEnvelope(episode, showTitle, showArtworkUrl))
                          }
                        >
                          {showArtworkUrl ? (
                            <img
                              className="podcasts-new-episode-art"
                              src={showArtworkUrl}
                              alt=""
                              aria-hidden
                            />
                          ) : (
                            <span className="podcasts-new-episode-art" aria-hidden />
                          )}
                          <span className="podcasts-new-episode-text">
                            <span className="podcasts-new-episode-title">{episode.title}</span>
                            <span className="podcasts-new-episode-show">{showTitle}</span>
                          </span>
                          <Play className="w-4 h-4 text-accent shrink-0" aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              <PodcastLibraryShowGrid
                subscriptions={visibleSubscriptions}
                unplayedByFeed={unplayedByFeed}
                episodeCountByFeed={episodeCountByFeed}
                onOpenShow={openShow}
                onDiscoverMore={() => selectTab('discover')}
                onUnsubscribe={handleUnsubscribe}
              />
              {/* Import lives with the user's own shows, not only under Discover — Library
                  is the landing tab and importing an OPML is a library action. Collapsed
                  by default so it never competes with the show grid. */}
              <PodcastManualSubscribeSection
                onSubscribed={handleManualSubscribed}
                onError={setError}
              />
            </div>
          )}
        </>
      )}
        </>
      ) : null}
    </div>
  );
}
