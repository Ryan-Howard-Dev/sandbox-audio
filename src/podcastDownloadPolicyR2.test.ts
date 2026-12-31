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
import { saveStreamCacheEnabled, saveStreamCacheLimitMb, loadStreamCacheEnabled } from './sandboxSettings';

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
  mocks.cache.clear(); mocks.listeners.clear(); mocks.cacheEnabled=true; mocks.check.mockImplementation((e:MediaEnvelope)=>loadStreamCacheEnabled()&&mocks.cache.has(e.envelopeId));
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

const globalCount = () => host.querySelector<HTMLButtonElement>('.podcasts-tab--downloaded')?.getAttribute('aria-label');
describe('cache policy R2: exact real setting events and scoped invalidation',()=>{
 it('pure disable/re-enable atomically refreshes show badge, view, global badge without synthetic cache event',async()=>{
  const {onPlay}=await seed();await click(filter('Downloaded'));expect(count()).toBe('80');expect(rows()).toHaveLength(40);expect(globalCount()).toBe('Downloaded episodes, 80');
  mocks.check.mockClear();
  await act(async()=>saveStreamCacheEnabled(false));
  console.log('pure disable',count(),rows().length,globalCount(),mocks.check.mock.calls.length);expect.soft(count()).toBe('0');expect.soft(rows()).toEqual([]);expect.soft(globalCount()).toBe('Downloaded episodes');measured('pure disable checks',0);
  await act(async()=>saveStreamCacheEnabled(true));
  expect(count()).toBe('80');expect(rows()).toHaveLength(40);expect(globalCount()).toBe('Downloaded episodes, 80');measured('pure re-enable checks',240);
  expect(onPlay).not.toHaveBeenCalled();
 });
 it('same enable value, quota update and unrelated settings event do not rescan; actual membership notification does',async()=>{
  await seed();await click(filter('Downloaded'));mocks.check.mockClear();
  await act(async()=>saveStreamCacheEnabled(true));measured('same enable checks',0);expect(count()).toBe('80');
  await act(async()=>saveStreamCacheLimitMb(1000));measured('quota only checks',0);expect(count()).toBe('80');
  await act(async()=>window.dispatchEvent(new Event('sandbox-settings-change')));measured('unrelated setting checks',0);
  await act(async()=>{mocks.cache.delete('podcast:a:0');notifyCache();});measured('committed membership checks',240);
  expect(count()).toBe('79');expect(rows()[0]).toBe('1');expect(globalCount()).toBe('Downloaded episodes, 79');
 });
 it('listener is removed on unmount; later real policy changes cannot schedule cache lookups',async()=>{
  const add=vi.spyOn(window,'addEventListener'),remove=vi.spyOn(window,'removeEventListener');
  try {
   await seed();await click(filter('Downloaded'));
   const added=add.mock.calls.filter(c=>c[0]==='sandbox-settings-change').map(c=>c[1]);
   expect.soft(added.length).toBeGreaterThan(0);
   await mount(null);
   for(const f of added)expect(remove.mock.calls.some(c=>c[0]==='sandbox-settings-change'&&c[1]===f)).toBe(true);
   mocks.check.mockClear();await act(async()=>{saveStreamCacheEnabled(false);saveStreamCacheEnabled(true);saveStreamCacheLimitMb(500);});
   measured('post-unmount checks',0);expect(mocks.listeners.size).toBe(0);
  } finally {add.mockRestore();remove.mockRestore();}
 });
});
