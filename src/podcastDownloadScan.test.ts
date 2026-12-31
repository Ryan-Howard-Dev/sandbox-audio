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
  save: vi.fn(), remove: vi.fn(), warm: vi.fn(), cache: new Set<string>(), check:vi.fn(), cacheEnabled:true,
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
  isEnvelopeStreamCached: (e: MediaEnvelope) => mocks.check(e),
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
vi.mock('./components/podcasts/PodcastEpisodeRow',()=>({default:({episode}:{episode:PodcastEpisode})=>React.createElement('span',{className:'podcasts-show-episode-title','data-episode-id':episode.id},episode.title)}));
vi.mock('./components/podcasts/PodcastManualSubscribeSection', () => ({ default: () => null }));
vi.mock('./components/LockerMoreMenu', () => ({ default: () => null }));
vi.mock('./components/locker/LockerRowActions', () => ({ default: () => null }));
vi.mock('./components/NotificationBellButton', () => ({ default: () => null }));
vi.mock('./uiTapFeedback', () => ({ tapHaptic: vi.fn() }));
vi.mock('./displaySanitize', () => ({ proxiedArtworkUrl: (url: string) => url }));

import PodcastDiscoverPanel from './components/podcasts/PodcastDiscoverPanel';
import PodcastEpisodeRow from './components/podcasts/PodcastEpisodeRow';
import PodcastsView from './stations/PodcastsView';
import { addSubscription, saveEpisodesForFeed, loadEpisodesForFeed, markEpisodePlayed, markEpisodeUnplayed } from './podcastStorage';
import { saveStreamCacheEnabled } from './sandboxSettings';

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
  mocks.cache.clear(); mocks.listeners.clear(); mocks.cacheEnabled=true; mocks.check.mockImplementation((e:MediaEnvelope)=>mocks.cacheEnabled&&mocks.cache.has(e.envelopeId));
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


const rows = () => [...host.querySelectorAll<HTMLElement>('.podcasts-show-episode-title')].map(e=>e.dataset.episodeId);
const filter = (name:'All'|'Unplayed'|'Downloaded') => [...host.querySelectorAll<HTMLButtonElement>('.podcasts-show-detail-filter-bar button')].find(e=>e.textContent?.trim().startsWith(name))!;
const count = () => filter('Downloaded').querySelector('.podcasts-count-badge')?.textContent?.trim() ?? '0';
const seed = async (n=120,k=80) => {
 const all=Array.from({length:n},(_,i)=>({...ep('a',String(i),`Episode ${i}`),publishedAt:1000-i}));
 addSubscription(subscription(a));saveEpisodesForFeed(a.id,all);
 for(let i=0;i<k;i++)mocks.cache.add(`podcast:a:${i}`);
 const onPlay=vi.fn();await mount(React.createElement(PodcastsView,{activeEnvelopeId:null,onPlay}));
 await click(button('Open Show Alpha'));return {all,onPlay};
};
const measured = (label:string,expected:number)=>{const n=mocks.check.mock.calls.length;console.log(label,n);expect.soft(n).toBe(expected);mocks.check.mockClear();};
describe('Podcast download membership scan reused across count, filter and pagination',()=>{
 it('opening Downloaded and paging use the admitted subset without another whole-feed cache scan',async()=>{
  const {onPlay}=await seed();expect(count()).toBe('80');mocks.check.mockClear();
  await click(filter('Downloaded'));measured('downloaded filter checks',0);
  expect(rows()).toEqual(Array.from({length:40},(_,i)=>String(i)));expect(count()).toBe('80');
  await click(button('Show more (40 remaining)'));measured('show more checks',0);
  expect(rows()).toEqual(Array.from({length:80},(_,i)=>String(i)));
  await click(filter('All'));expect(rows()).toHaveLength(40);await click(filter('Downloaded'));measured('switch back checks',0);
  expect(rows()).toHaveLength(40);expect(onPlay).not.toHaveBeenCalled();
 });
 it('actual cache notification recomputes one show subset, transfers count/list together, preserves order',async()=>{
  const {onPlay}=await seed();await click(filter('Downloaded'));mocks.check.mockClear();
  await act(async()=>{mocks.cache.delete('podcast:a:0');mocks.cache.add('podcast:a:80');notifyCache();});
  // 120 global offline-library checks + 120 currently opened show checks; child row stub isolates these exact parent scans.
  measured('cache change checks including global offline scan',240);
  expect(count()).toBe('80');expect(rows()).toEqual(Array.from({length:40},(_,i)=>String(i+1)));
  await click(button('Show more (40 remaining)'));expect(rows().at(-1)).toBe('80');expect(onPlay).not.toHaveBeenCalled();
 });
 it('played-only notifications do not rescan unchanged download membership; unplayed filter remains live',async()=>{
  await seed();await click(filter('Downloaded'));mocks.check.mockClear();
  await act(async()=>markEpisodePlayed('0'));measured('played-only checks',0);
  expect(count()).toBe('80');expect(rows()[0]).toBe('0');await click(filter('Unplayed'));expect(rows()).not.toContain('0');
  await act(async()=>markEpisodeUnplayed('0'));expect(rows()[0]).toBe('0');
 });
 it('cache policy enable/disable and feed refresh cannot leave a stale subset or badge',async()=>{
  const {all}=await seed();await click(filter('Downloaded'));
  await act(async()=>{mocks.cacheEnabled=false;saveStreamCacheEnabled(false);notifyCache();});
  expect(count()).toBe('0');expect(rows()).toEqual([]);
  await act(async()=>{mocks.cacheEnabled=true;saveStreamCacheEnabled(true);notifyCache();});
  expect(count()).toBe('80');expect(rows()).toHaveLength(40);
  const fresh=Array.from({length:121},(_,i)=>({...ep('a',String(i+500),`Fresh ${i}`),publishedAt:2000-i}));
  mocks.feed.mockResolvedValueOnce({subscription:subscription(a),episodes:fresh});
  await act(async()=>{mocks.cache.clear();mocks.cache.add('podcast:a:620');notifyCache();});
  await click(button('Refresh'));
  expect(loadEpisodesForFeed(a.id)).toHaveLength(120);expect(count()).toBe('1');expect(rows()).toEqual(['620']);
  expect(all).toHaveLength(120);
 });
});
