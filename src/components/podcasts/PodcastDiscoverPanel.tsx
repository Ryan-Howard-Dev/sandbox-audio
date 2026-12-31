import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Loader2,
  Play,
  Plus,
  Podcast,
  Search,
  TrendingUp,
} from 'lucide-react';
import type { MediaEnvelope } from '../../sandboxLayer1';
import {
  fetchCatalogShowEpisodes,
  fetchTrendingPodcastShows,
  isSubscribedToFeed,
  PODCAST_DISCOVER_CATEGORIES,
  searchPodcastCatalogShows,
  subscribeFromCatalogShow,
  type PodcastCatalogShow,
} from '../../podcastCatalog';
import { episodeEnvelope } from '../../podcastSearch';
import type { PodcastEpisode } from '../../podcastStorage';
import { proxiedArtworkUrl } from '../../displaySanitize';
import { seedGradient } from '../../seedGradient';
import PodcastEpisodeRow from './PodcastEpisodeRow';

export interface PodcastDiscoverPanelProps {
  onPlay: (env: MediaEnvelope) => void;
  onPrimePlay?: (env: MediaEnvelope) => void;
  onAddToQueue?: (env: MediaEnvelope) => void;
  onSubscribed?: () => void;
  onError?: (message: string) => void;
  activeEnvelopeId?: string | null;
}

function ShowCard({
  show,
  subscribing,
  onOpen,
  onSubscribe,
  registerOpenButton,
}: {
  show: PodcastCatalogShow;
  subscribing: boolean;
  onOpen: () => void;
  onSubscribe: () => void;
  registerOpenButton: (node: HTMLButtonElement | null) => void;
}) {
  const subscribed = isSubscribedToFeed(show.feedUrl);
  const art = proxiedArtworkUrl(show.artworkUrl);

  return (
    <article className="podcasts-discover-card">
      <button
        ref={registerOpenButton}
        type="button"
        className="podcasts-discover-card-open touch-manipulation"
        onClick={onOpen}
        aria-label={`View episodes for ${show.title}`}
      >
        <span className="podcasts-discover-card-art" aria-hidden>
          {art ? (
            <img src={art} alt="" className="w-full h-full object-cover" />
          ) : (
            <span className="block w-full h-full" style={{ background: seedGradient(show.title) }} />
          )}
        </span>
        <span className="podcasts-discover-card-body">
          <span className="podcasts-discover-card-title">{show.title}</span>
          <span className="podcasts-discover-card-author">{show.author}</span>
          {show.description ? (
            <span className="podcasts-discover-card-desc">{show.description}</span>
          ) : null}
        </span>
      </button>
      <div className="podcasts-discover-card-actions">
        <button
          type="button"
          className="podcasts-discover-btn touch-manipulation"
          onClick={onSubscribe}
          disabled={subscribing || subscribed}
          aria-busy={subscribing}
          aria-label={subscribed ? `Subscribed to ${show.title}` : `Subscribe to ${show.title}`}
        >
          {subscribing ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
          ) : subscribed ? (
            'Subscribed'
          ) : (
            <>
              <Plus className="w-3.5 h-3.5" aria-hidden />
              Subscribe
            </>
          )}
        </button>
      </div>
    </article>
  );
}

function ShowEpisodesView({
  show,
  episodes,
  loading,
  busy,
  activeEnvelopeId,
  onBack,
  onPlayEpisode,
  onPrimePlayEpisode,
  onSubscribe,
  onPlayLatest,
  onAddToQueue,
  onError,
  loadError,
}: {
  show: PodcastCatalogShow;
  episodes: PodcastEpisode[];
  loading: boolean;
  loadError: string | null;
  busy: boolean;
  activeEnvelopeId?: string | null;
  onBack: () => void;
  onPlayEpisode: (episode: PodcastEpisode) => void;
  onPrimePlayEpisode?: (episode: PodcastEpisode) => void;
  onSubscribe: () => void;
  onPlayLatest: () => void;
  onAddToQueue?: (env: MediaEnvelope) => void;
  onError?: (message: string) => void;
}) {
  const subscribed = isSubscribedToFeed(show.feedUrl);
  const art = proxiedArtworkUrl(show.artworkUrl);
  const backRef = useRef<HTMLButtonElement>(null);
  useEffect(() => { backRef.current?.focus(); }, [show.id]);

  return (
    <div className="podcasts-show-detail">
      <button ref={backRef} type="button" className="podcasts-show-detail-back touch-manipulation" onClick={onBack}>
        <ArrowLeft className="w-4 h-4" />
        Back to results
      </button>

      <header className="podcasts-show-detail-head">
        <div className="podcasts-show-detail-art">
          {art ? (
            <img src={art} alt="" className="w-full h-full object-cover" />
          ) : (
            <div className="w-full h-full" style={{ background: seedGradient(show.title) }} />
          )}
        </div>
        <div className="podcasts-show-detail-copy min-w-0">
          <h2 className="podcasts-show-detail-title">{show.title}</h2>
          <p className="podcasts-show-detail-author">{show.author}</p>
          {show.description ? (
            <p className="podcasts-show-detail-desc">{show.description}</p>
          ) : null}
          <div className="podcasts-show-detail-actions">
            <button
              type="button"
              className="podcasts-discover-btn podcasts-discover-btn--primary touch-manipulation"
              onClick={onPlayLatest}
              disabled={busy || episodes.length === 0}
            >
              <Play className="w-3.5 h-3.5" aria-hidden />
              Play latest
            </button>
            <button
              type="button"
              className="podcasts-discover-btn touch-manipulation"
              onClick={onSubscribe}
              disabled={busy || subscribed}
            >
              {busy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : subscribed ? (
                'Subscribed'
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" aria-hidden />
                  Subscribe
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <h3 className="podcasts-show-detail-episodes-label">
        Episodes
        {episodes.length > 0 ? ` (${episodes.length})` : ''}
      </h3>

      {loading ? (
        <div className="podcasts-show-detail-loading" role="status" aria-live="polite">
          <Loader2 className="w-5 h-5 animate-spin text-accent" />
          <span>Loading episodes…</span>
        </div>
      ) : loadError ? (
        <p className="podcasts-discover-empty font-mono text-xs text-[var(--text-dim)]" role="alert">
          {loadError}
        </p>
      ) : episodes.length === 0 ? (
        <p className="podcasts-discover-empty font-mono text-xs text-[var(--text-dim)]" role="status">
          No episodes found in this feed yet.
        </p>
      ) : (
        <ul className="podcasts-show-detail-list divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-card)]/40 overflow-hidden">
          {episodes.map((episode) => (
            <li key={episode.id}>
              <PodcastEpisodeRow
                episode={episode}
                feedTitle={show.title}
                feedArtworkUrl={show.artworkUrl}
                activeEnvelopeId={activeEnvelopeId}
                onPlay={() => onPlayEpisode(episode)}
                onPrimePlay={
                  onPrimePlayEpisode
                    ? () => onPrimePlayEpisode(episode)
                    : undefined
                }
                onAddToQueue={onAddToQueue}
                onError={onError}
                variant="discover"
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function PodcastDiscoverPanel({
  onPlay,
  onPrimePlay,
  onAddToQueue,
  onSubscribed,
  onError,
  activeEnvelopeId,
}: PodcastDiscoverPanelProps) {
  const [query, setQuery] = useState('');
  const [submittedQuery, setSubmittedQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [trendingError, setTrendingError] = useState<string | null>(null);
  const [trending, setTrending] = useState<PodcastCatalogShow[]>([]);
  const [results, setResults] = useState<PodcastCatalogShow[]>([]);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [loadingTrending, setLoadingTrending] = useState(true);
  const [busyShowIds, setBusyShowIds] = useState<Set<string>>(new Set());
  const [selectedShow, setSelectedShow] = useState<PodcastCatalogShow | null>(null);
  const [showEpisodes, setShowEpisodes] = useState<PodcastEpisode[]>([]);
  const [loadingEpisodes, setLoadingEpisodes] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const mounted = useRef(false);
  const searchGeneration = useRef(0);
  const detailGeneration = useRef(0);
  const playGeneration = useRef(0);
  const selectedShowId = useRef<string | null>(null);
  const busyShows = useRef(new Set<string>());
  const focusReturnShow = useRef<string | null>(null);
  const openButtons = useRef(new Map<string, HTMLButtonElement>());
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    mounted.current = true;
    let cancelled = false;
    setLoadingTrending(true);
    void fetchTrendingPodcastShows(16).then((shows) => {
      if (!cancelled) setTrending(shows);
    }).catch((e) => {
      if (!cancelled) setTrendingError(e instanceof Error ? e.message : 'Could not load trending podcasts');
    }).finally(() => {
      if (!cancelled) setLoadingTrending(false);
    });
    return () => {
      cancelled = true;
      mounted.current = false;
      searchGeneration.current += 1;
      detailGeneration.current += 1;
      playGeneration.current += 1;
    };
  }, []);

  useEffect(() => {
    if (selectedShow || !focusReturnShow.current) return;
    const target = openButtons.current.get(focusReturnShow.current) ?? searchRef.current;
    focusReturnShow.current = null;
    target?.focus();
  }, [selectedShow]);

  const runSearch = useCallback(async (q: string) => {
    const trimmed = q.trim();
    const generation = ++searchGeneration.current;
    setResults([]);
    setSearchError(null);
    setSubmittedQuery(trimmed.length >= 2 ? trimmed : '');
    if (trimmed.length < 2) {
      setSearching(false);
      return;
    }
    setSearching(true);
    try {
      const shows = await searchPodcastCatalogShows(trimmed, 24);
      if (mounted.current && generation === searchGeneration.current) setResults(shows);
    } catch (e) {
      if (mounted.current && generation === searchGeneration.current) {
        setSearchError(e instanceof Error ? e.message : 'Search failed');
      }
    } finally {
      if (mounted.current && generation === searchGeneration.current) setSearching(false);
    }
  }, []);

  const handleSubscribeAndPlay = useCallback(
    async (show: PodcastCatalogShow, intent: 'subscribe' | 'play-latest') => {
      if (busyShows.current.has(show.id)) return;
      busyShows.current.add(show.id);
      setBusyShowIds(new Set(busyShows.current));
      const playIntent = intent === 'play-latest' ? ++playGeneration.current : null;
      try {
        const { subscription, episodes } = await subscribeFromCatalogShow(show);
        if (!mounted.current) return;
        onSubscribed?.();
        if (selectedShowId.current === show.id) {
          ++detailGeneration.current;
          setShowEpisodes(episodes);
          setLoadingEpisodes(false);
          setLoadError(null);
        }
        if (playIntent !== null && playIntent === playGeneration.current) {
          if (episodes.length > 0) {
            const ep = episodes[0]!;
            onPlay(episodeEnvelope(ep, subscription.title, subscription.artworkUrl ?? show.artworkUrl));
          } else {
            onError?.('No episodes found in this feed yet.');
          }
        }
      } catch (e) {
        if (mounted.current) onError?.(e instanceof Error ? e.message : 'Could not subscribe');
      } finally {
        busyShows.current.delete(show.id);
        if (mounted.current) setBusyShowIds(new Set(busyShows.current));
      }
    },
    [onPlay, onSubscribed, onError],
  );

  const openShow = useCallback(async (show: PodcastCatalogShow) => {
    const generation = ++detailGeneration.current;
    selectedShowId.current = show.id;
    focusReturnShow.current = show.id;
    setSelectedShow(show);
    setShowEpisodes([]);
    setLoadError(null);
    setLoadingEpisodes(true);
    try {
      const episodes = await fetchCatalogShowEpisodes(show);
      if (mounted.current && generation === detailGeneration.current) setShowEpisodes(episodes);
    } catch (e) {
      if (mounted.current && generation === detailGeneration.current) {
        setLoadError(e instanceof Error ? e.message : 'Could not load episodes');
      }
    } finally {
      if (mounted.current && generation === detailGeneration.current) setLoadingEpisodes(false);
    }
  }, []);

  const closeShow = () => {
    ++detailGeneration.current;
    selectedShowId.current = null;
    setSelectedShow(null);
    setShowEpisodes([]);
    setLoadingEpisodes(false);
    setLoadError(null);
  };

  const handleCategory = (categoryId: string, categoryQuery: string) => {
    setActiveCategory(categoryId);
    setQuery(categoryQuery);
    void runSearch(categoryQuery);
  };
  const showingSearch = Boolean(submittedQuery);
  const displayShows = showingSearch ? results : trending;
  const visibleError = showingSearch ? searchError : trendingError;
  const isLoading = showingSearch ? searching : loadingTrending;
  const sectionTitle = showingSearch ? `Results for “${submittedQuery}”` : 'Trending worldwide';

  if (selectedShow) {
    return (
      <ShowEpisodesView
        show={selectedShow}
        episodes={showEpisodes}
        loading={loadingEpisodes}
        busy={busyShowIds.has(selectedShow.id)}
        loadError={loadError}
        activeEnvelopeId={activeEnvelopeId}
        onBack={closeShow}
        onPlayEpisode={(episode) =>
          onPlay(episodeEnvelope(episode, selectedShow.title, selectedShow.artworkUrl))
        }
        onPrimePlayEpisode={
          onPrimePlay
            ? (episode) =>
                onPrimePlay(
                  episodeEnvelope(episode, selectedShow.title, selectedShow.artworkUrl),
                )
            : undefined
        }
        onSubscribe={() => void handleSubscribeAndPlay(selectedShow, 'subscribe')}
        onPlayLatest={() => void handleSubscribeAndPlay(selectedShow, 'play-latest')}
        onAddToQueue={onAddToQueue}
        onError={onError}
      />
    );
  }

  return (
    <div className="podcasts-discover">
      {/* The search field and results say what this tab is. A hero card explaining it was
          onboarding copy with no expiry — Music has no equivalent and does not need one. */}
      <form
        className="podcasts-discover-search"
        onSubmit={(e) => {
          e.preventDefault();
          setActiveCategory(null);
          void runSearch(query);
        }}
      >
        <Search className="w-4 h-4 text-[var(--text-dim)] shrink-0" aria-hidden />
        <input
          ref={searchRef}
          type="search"
          value={query}
          onChange={(e) => {
            const value = e.target.value;
            setQuery(value);
            setActiveCategory(null);
            if (!value.trim()) void runSearch('');
          }}
          placeholder="Search podcasts, hosts, topics…"
          className="podcasts-discover-search-input"
          aria-label="Search global podcasts"
        />
        <button type="submit" className="podcasts-discover-submit touch-manipulation" aria-label="Search podcasts">
          {searching ? <Loader2 className="w-5 h-5 animate-spin" aria-hidden /> : <Search className="w-5 h-5" aria-hidden />}
        </button>
      </form>

      <div className="podcasts-discover-categories hide-scrollbar">
        {PODCAST_DISCOVER_CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            className={`podcasts-discover-chip touch-manipulation${activeCategory === cat.id ? ' podcasts-discover-chip--active' : ''}`}
            aria-pressed={activeCategory === cat.id}
            onClick={() => handleCategory(cat.id, cat.query)}
          >
            {cat.label}
          </button>
        ))}
      </div>

      <div className="podcasts-discover-section-head">
        {!showingSearch ? (
          <TrendingUp className="w-4 h-4 text-accent" aria-hidden />
        ) : (
          <Podcast className="w-4 h-4 text-accent" aria-hidden />
        )}
        <h2 className="podcasts-discover-section-title">{sectionTitle}</h2>
        {isLoading ? (
          <Loader2 className="w-4 h-4 animate-spin text-accent ml-auto" aria-hidden />
        ) : null}
      </div>

      {isLoading ? (
        <p className="podcasts-discover-empty" role="status">Loading podcasts…</p>
      ) : visibleError ? (
        <p className="podcasts-discover-empty" role="alert">{visibleError}</p>
      ) : displayShows.length === 0 ? (
        <p className="podcasts-discover-empty" role="status">
          {showingSearch ? 'No podcasts match this search.' : 'No trending podcasts available. Try searching for a show.'}
        </p>
      ) : null}
      {!isLoading && !visibleError && displayShows.length > 0 ? (
        <div className="podcasts-discover-grid" aria-live="polite">
          {displayShows.map((show) => (
            <div key={show.id}>
              <ShowCard
                show={show}
                subscribing={busyShowIds.has(show.id)}
                registerOpenButton={(node) => {
                  if (node) openButtons.current.set(show.id, node);
                  else openButtons.current.delete(show.id);
                }}
                onOpen={() => void openShow(show)}
                onSubscribe={() => void handleSubscribeAndPlay(show, 'subscribe')}
              />
            </div>
          ))}
        </div>
      ) : null}

    </div>
  );
}
