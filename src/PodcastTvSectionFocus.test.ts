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


import TVNavigation from './components/TVNavigation';
vi.mock('./tvDetection',()=>({detectTVPlatform:()=>true}));
const play=vi.fn(),toggle=vi.fn(),select=vi.fn();
const sections=()=>Array.from(host.querySelectorAll<HTMLButtonElement>('nav[aria-label="Podcast sections"] > button'));
const press=async (target:HTMLElement,key:string,keyCode=0)=>{
 target.focus(); const e=new KeyboardEvent('keydown',{key,keyCode,bubbles:true,cancelable:true});
 await act(async()=>target.dispatchEvent(e));return e;
};
beforeEach(()=>{play.mockClear();toggle.mockClear();select.mockClear();});
const mountPair=async()=>{
 addSubscription(subscription(a));saveEpisodesForFeed(a.id,[ep(a.id,'1','Alpha episode')]);
 await mount(React.createElement(React.Fragment,null,
  React.createElement(TVNavigation,{activeStation:'podcasts',isOpen:false,onSelectStation:select,onToggleOpen:toggle,podcastsEnabled:true,audiobooksEnabled:true}),
  React.createElement(PodcastsView,{activeEnvelopeId:null,onPlay:play})));
 expect(sections()).toHaveLength(3);
};
describe('TV Podcast section D-pad ownership',()=>{
 it('moves right from Library to Discover without activating a section or playback',async()=>{
  await mountPair();const [library,discover]=sections();
  const e=await press(library,'ArrowRight');expect(e.defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(discover);expect(library.getAttribute('aria-current')).toBe('page');
  expect(toggle).not.toHaveBeenCalled();expect(play).not.toHaveBeenCalled();
  await click(discover);expect(discover.getAttribute('aria-current')).toBe('page');
 });
 it('moves left from Discover to Library without opening the station drawer',async()=>{
  await mountPair();const [library,discover]=sections();await click(discover);
  const e=await press(discover,'ArrowLeft');expect(e.defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(library);expect(toggle).not.toHaveBeenCalled();
  expect(discover.getAttribute('aria-current')).toBe('page');expect(play).not.toHaveBeenCalled();
 });
 it('moves left from Downloaded with legacy remote key code without triggering drawer',async()=>{
  await mountPair();const [,discover,downloaded]=sections();await click(downloaded);
  const e=await press(downloaded,'Unidentified',37);expect(e.defaultPrevented).toBe(true);
  expect(document.activeElement).toBe(discover);expect(toggle).not.toHaveBeenCalled();expect(play).not.toHaveBeenCalled();
 });
 it('allows navigation drawer at left edge and leaves right edge to platform',async()=>{
  await mountPair();const [library,,downloaded]=sections();
  const e=await press(library,'ArrowLeft');expect(e.defaultPrevented).toBe(true);expect(toggle).toHaveBeenCalledExactlyOnceWith(true);
  toggle.mockClear();const right=await press(downloaded,'ArrowRight');expect(right.defaultPrevented).toBe(false);expect(toggle).not.toHaveBeenCalled();expect(play).not.toHaveBeenCalled();
 });
});
