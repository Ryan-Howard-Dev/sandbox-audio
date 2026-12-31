/** @vitest-environment jsdom */
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PodcastCatalogShow } from './podcastCatalog';
import type { PodcastEpisode, PodcastSubscription } from './podcastStorage';
import type { MediaEnvelope } from './sandboxLayer1';

const mocks = vi.hoisted(() => ({
  search: vi.fn(), trending: vi.fn(), detail: vi.fn(), subscribe: vi.fn(),
  feed: vi.fn(), mirror: vi.fn(), transcript: vi.fn(), pull: vi.fn(), sync: vi.fn(),
  save: vi.fn(), remove: vi.fn(), warm: vi.fn(), cache: new Set<string>(),
  listeners: new Set<() => void>(),
}));
vi.mock('./podcastCatalog', () => ({
  fetchTrendingPodcastShows: mocks.trending,
  searchPodcastCatalogShows: mocks.search,
  fetchCatalogShowEpisodes: mocks.detail,
  subscribeFromCatalogShow: mocks.subscribe,
  isSubscribedToFeed: () => false,
  PODCAST_DISCOVER_CATEGORIES: [
    {id:'news',label:'News',query:'news daily podcast'},
    {id:'tech',label:'Tech',query:'technology podcast'},
    {id:'sports',label:'Sports',query:'sports podcast'},
  ],
}));
vi.mock('./podcastSearch', () => ({
  episodeEnvelope: (ep: PodcastEpisode, title: string): MediaEnvelope => ({
    envelopeId:`podcast:${ep.feedId}:${ep.id}`,
    title:ep.title,artist:title,url:ep.audioUrl,durationSeconds:ep.durationSeconds??0,
    provider:'https',transport:'element-src',sourceId:ep.id,
  }),
}));
vi.mock('./streamCache', () => ({
  isEnvelopeStreamCached: (e: MediaEnvelope) => mocks.cache.has(e.envelopeId),
  cacheEnvelopeForOffline: mocks.save,
  removeEnvelopeFromStreamCache: mocks.remove,
  warmStreamCacheIndex: mocks.warm,
  subscribeStreamCache: (f: () => void) => { mocks.listeners.add(f); return () => mocks.listeners.delete(f); },
}));
vi.mock('./podcastRss', () => ({ fetchPodcastFeed: mocks.feed }));
vi.mock('./podcastMirrorSync', () => ({ fetchPodcastMirrorStatus: mocks.mirror, requestPodcastMirrorPull: mocks.pull, syncPodcastSubscriptionsToMirror: mocks.sync }));
vi.mock('./podcastTranscriptSearch', () => ({ fetchPodcastTranscriptStatus: mocks.transcript }));
vi.mock('./podcastEpisodeSync', () => ({ onPodcastEpisodesUpdated: vi.fn() }));
vi.mock('./podcastEpisodeNotifications', () => ({ markPodcastEpisodesSeen: vi.fn() }));
vi.mock('./podcastRulesSync', () => ({ syncPodcastRulesToTier34: vi.fn(async () => true) }));
vi.mock('./components/podcasts/PodcastManualSubscribeSection', () => ({ default: () => null }));
vi.mock('./components/LockerMoreMenu', () => ({ default: () => null }));
vi.mock('./components/locker/LockerRowActions', () => ({ default: () => null }));
vi.mock('./components/NotificationBellButton', () => ({ default: () => null }));
vi.mock('./uiTapFeedback', () => ({ tapHaptic: vi.fn() }));
vi.mock('./displaySanitize', () => ({ proxiedArtworkUrl: (url: string) => url }));

import PodcastDiscoverPanel from './components/podcasts/PodcastDiscoverPanel';
import PodcastEpisodeRow from './components/podcasts/PodcastEpisodeRow';
import PodcastsView from './stations/PodcastsView';
import { addSubscription, saveEpisodesForFeed, loadEpisodesForFeed } from './podcastStorage';

let root: Root;
let host: HTMLDivElement;
const a: PodcastCatalogShow = {id:'a',title:'Show Alpha',author:'Host A',feedUrl:'https://example.invalid/a',source:'itunes'};
const b: PodcastCatalogShow = {id:'b',title:'Show Beta',author:'Host B',feedUrl:'https://example.invalid/b',source:'itunes'};
const c: PodcastCatalogShow = {id:'c',title:'Show Gamma',author:'Host C',feedUrl:'https://example.invalid/c',source:'itunes'};
const ep = (feedId:string,id:string,title:string): PodcastEpisode => ({feedId,id,title,audioUrl:`https://example.invalid/${id}.mp3`,description:'Fixture description',durationSeconds:180});
const subscription = (s: PodcastCatalogShow): PodcastSubscription => ({id:s.id,title:s.title,feedUrl:s.feedUrl,subscribedAt:Date.now()});
const deferred = <T>() => { let resolve!: (v:T)=>void; let reject!: (e:Error)=>void; const promise = new Promise<T>((res,rej)=>{resolve=res;reject=rej;}); return {promise,resolve,reject}; };
const mount = async (node: React.ReactNode) => { await act(async()=>root.render(node)); };
const click = async (node: HTMLElement) => { expect(node).toBeTruthy(); await act(async()=>node.click()); };
const button = (label:string) => [...host.querySelectorAll<HTMLButtonElement>('button')].find(x=> x.getAttribute('aria-label')===label || x.textContent?.trim()===label)!;
const notifyCache = () => mocks.listeners.forEach(fn=>fn());

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  Object.values(mocks).forEach(m=>{if (typeof m==='function' && 'mockReset' in m) (m as ReturnType<typeof vi.fn>).mockReset();});
  mocks.cache.clear(); mocks.listeners.clear();
  mocks.trending.mockResolvedValue([a,b]);
  mocks.search.mockResolvedValue([]);
  mocks.detail.mockResolvedValue([]);
  mocks.subscribe.mockImplementation(async (s:PodcastCatalogShow)=>({subscription:subscription(s),episodes:[ep(s.id,'1','Latest '+s.title)]}));
  mocks.warm.mockResolvedValue(undefined);
  mocks.save.mockResolvedValue(undefined);
  mocks.remove.mockResolvedValue(false);
  mocks.mirror.mockResolvedValue(null); mocks.transcript.mockResolvedValue(null); mocks.sync.mockResolvedValue(true); mocks.pull.mockResolvedValue(true);
  host=document.createElement('div');host.className='shell-root shell-root--tv'; document.body.append(host);root=createRoot(host);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();});

describe('Podcast-only R2 ownership and accessibility',()=>{
  it('latest search owns results; empty search does not show trending as a match',async()=>{
    const first=deferred<PodcastCatalogShow[]>(),second=deferred<PodcastCatalogShow[]>();
    mocks.search.mockImplementationOnce(()=>first.promise).mockImplementationOnce(()=>second.promise).mockResolvedValueOnce([]);
    await mount(React.createElement(PodcastDiscoverPanel,{onPlay:vi.fn()}));
    expect(button('View episodes for Show Alpha')).toBeTruthy();
    expect(button('Search podcasts')).toBeTruthy();
    await click(button('News'));await click(button('Tech'));
    await act(async()=>{second.resolve([c]);});
    expect(host.textContent).toContain('Results for “technology podcast”');
    expect(button('View episodes for Show Gamma')).toBeTruthy();
    await act(async()=>{first.resolve([a]);});
    expect(button('View episodes for Show Alpha')).toBeFalsy();
    await click(button('Sports'));
    expect(host.querySelector('[role=status]')?.textContent).toContain('No podcasts match this search');
    expect(button('View episodes for Show Alpha')).toBeFalsy();
  });
  it('native sibling buttons expose subscription independently; Subscribe never triggers playback; detail focus returns to original button',async()=>{
    const onPlay=vi.fn(),onSubscribed=vi.fn();
    const first=deferred<PodcastEpisode[]>(),second=deferred<PodcastEpisode[]>();
    mocks.detail.mockImplementationOnce(()=>first.promise).mockImplementationOnce(()=>second.promise);
    await mount(React.createElement(PodcastDiscoverPanel,{onPlay,onSubscribed}));
    expect(host.querySelector('button button,[role=button] button')).toBeNull();
    await click(button('Subscribe to Show Alpha'));
    expect(onSubscribed).toHaveBeenCalledTimes(1);expect(onPlay).not.toHaveBeenCalled();
    await click(button('View episodes for Show Alpha'));
    expect(document.activeElement).toBe(button('Back to results'));
    await click(button('Back to results'));
    expect(document.activeElement).toBe(button('View episodes for Show Alpha'));
    await click(button('View episodes for Show Beta'));
    await act(async()=>second.resolve([ep('b','2','Beta episode')]));
    await act(async()=>first.resolve([ep('a','1','Stale Alpha episode')]));
    expect(host.textContent).toContain('Beta episode');
    expect(host.textContent).not.toContain('Stale Alpha episode');
    await click(button('Play latest'));
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onPlay.mock.calls[0][0].envelopeId).toContain('podcast:b:');
  });
  it('trending request rejection becomes an error, not a permanent loading spinner',async()=>{
    mocks.trending.mockRejectedValueOnce(new Error('Catalog unavailable'));
    await mount(React.createElement(PodcastDiscoverPanel,{onPlay:vi.fn()}));
    expect(host.querySelector('[role=alert]')?.textContent).toBe('Catalog unavailable');
    expect(host.textContent).not.toContain('Loading podcasts');
  });
  it('offline save requires cache readback; failed removal never claims success; active episode cannot become permanently optimistic',async()=>{
    const episode=ep('a','1','Long episode '+'x'.repeat(180));
    const onError=vi.fn(),onPlay=vi.fn();
    const id='podcast:a:1';
    await mount(React.createElement(PodcastEpisodeRow,{episode,feedTitle:'Show A',onPlay,onError,activeEnvelopeId:id}));
    const primary=host.querySelector<HTMLButtonElement>('.podcasts-library-episode-main')!;
    expect(primary.getAttribute('aria-current')).toBe('true');
    expect(primary.getAttribute('aria-label')).toContain(episode.title);
    await click(primary);expect(host.querySelector('.podcasts-episode-play-btn')?.getAttribute('aria-busy')).toBe('false');
    await click(button('Save offline'));
    expect(onError).toHaveBeenLastCalledWith('Offline save could not be verified');
    expect(button('Save offline')).toBeTruthy();
    mocks.save.mockImplementationOnce(async()=>{mocks.cache.add(id);notifyCache();});
    await click(button('Save offline'));
    expect(button('Remove offline save')).toBeTruthy();
    await click(button('Remove offline save'));
    expect(onError).toHaveBeenLastCalledWith('Offline removal could not be verified');
    expect(button('Remove offline save')).toBeTruthy();
    mocks.remove.mockImplementationOnce(async()=>{mocks.cache.delete(id);notifyCache();return true;});
    await click(button('Remove offline save'));
    expect(button('Save offline')).toBeTruthy();
  });
  it('downloaded filter and count respond to actual cache notifications; focus returns to selected library show',async()=>{
    addSubscription(subscription(a)); saveEpisodesForFeed(a.id,[ep('a','1','Alpha episode')]);
    await mount(React.createElement(PodcastsView,{activeEnvelopeId:null,onPlay:vi.fn()}));
    await click(button('Open Show Alpha'));
    expect(document.activeElement).toBe(button('All shows'));
    const filter=host.querySelector<HTMLButtonElement>('.podcasts-show-detail-filter-bar button:last-child')!;
    await click(filter);
    expect(host.textContent).toContain('No downloaded episodes for this show');
    await act(async()=>{mocks.cache.add('podcast:a:1');notifyCache();});
    expect(host.querySelector('.podcasts-show-episode-title')?.textContent).toBe('Alpha episode');
    expect(filter.textContent).toContain('1');
    await act(async()=>{mocks.cache.clear();notifyCache();});
    expect(host.textContent).toContain('No downloaded episodes for this show');
    await click(button('All shows'));
    expect(document.activeElement).toBe(button('Open Show Alpha'));
  });
  it('keeps the full explicitly refreshed feed in the current drill-in despite the bounded persistent subset',async()=>{
    const all=Array.from({length:121},(_,i)=>ep('a',String(i),`Episode fixture ${i+1}`));
    addSubscription(subscription(a)); saveEpisodesForFeed(a.id,[ep('a','1','Single episode')]);
    mocks.feed.mockResolvedValueOnce({subscription:subscription(a),episodes:all});
    await mount(React.createElement(PodcastsView,{activeEnvelopeId:null,onPlay:vi.fn()}));
    await click(button('Open Show Alpha'));
    await click(button('Refresh'));
    expect(loadEpisodesForFeed(a.id)).toHaveLength(120);
    expect(host.querySelector('.podcasts-show-detail-episodes-label')?.textContent).toContain('121');
    expect(host.querySelectorAll('.podcasts-show-episode-title')).toHaveLength(40);
    expect(button('Show more (81 remaining)')).toBeTruthy();
  });
  it('late library refresh cannot overwrite newly selected feed; failed transcript/mirror statuses are visible',async()=>{
    const first=deferred<any>(),second=deferred<any>();
    mocks.feed.mockImplementationOnce(()=>first.promise).mockImplementationOnce(()=>second.promise);
    mocks.mirror.mockResolvedValue({enabled:true,mirroredEpisodeCount:2,pendingEpisodeCount:0});
    mocks.transcript.mockResolvedValue({enabled:true,whisperAvailable:true,transcriptCount:0,pendingCount:1,failedCount:2});
    mocks.pull.mockResolvedValue(false);
    addSubscription(subscription(a));saveEpisodesForFeed(a.id,[ep('a','1','Alpha episode')]);
    addSubscription(subscription(b));saveEpisodesForFeed(b.id,[ep('b','2','Beta episode')]);
    await mount(React.createElement(PodcastsView,{activeEnvelopeId:null,onPlay:vi.fn()}));
    await act(async()=>{await new Promise(r=>setTimeout(r,175));});
    expect(host.textContent).toContain('0 transcribed');
    expect(host.textContent).toContain('2 transcription failed');
    await click(button('Pull now'));
    expect(host.querySelector('[role=alert]')?.textContent).toContain('Mirror pull failed');
    const refresh=()=>[...host.querySelectorAll<HTMLButtonElement>('button')].find(x=>x.textContent?.trim()==='Refresh')!;
    await click(button('Open Show Alpha'));await click(refresh());
    await click(button('All shows'));await click(button('Open Show Beta'));await click(refresh());
    await act(async()=>second.resolve({subscription:subscription(b),episodes:[ep('b','2','Beta fresh episode')]}));
    await act(async()=>first.resolve({subscription:subscription(a),episodes:[ep('a','1','Alpha late episode')]}));
    expect(host.querySelector('.podcasts-show-episode-title')?.textContent).toBe('Beta fresh episode');
    expect(loadEpisodesForFeed(a.id)[0].title).toBe('Alpha late episode');
    expect(host.textContent).not.toContain('Alpha late episode');
  });
});
