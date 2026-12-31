// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import AudiobookChapterRow from './AudiobookChapterRow';
import type {MediaEnvelope} from '../../sandboxLayer1';
import type {AudiobookCatalogChapter} from '../../audiobookCatalog';
const effects=vi.hoisted(()=>({cache:vi.fn(),remove:vi.fn(),cached:vi.fn(()=>false),subscribe:vi.fn(()=>()=>{}),haptic:vi.fn()}));
vi.mock('../../streamCache',()=>({cacheEnvelopeForOffline:effects.cache,removeEnvelopeFromStreamCache:effects.remove,isEnvelopeStreamCached:effects.cached,subscribeStreamCache:effects.subscribe}));
vi.mock('../../uiTapFeedback',()=>({tapHaptic:effects.haptic}));
const chapters: AudiobookCatalogChapter[]=[{id:'first',bookId:'book',title:'First chapter',audioUrl:'https://fixture.invalid/first',durationSeconds:60,source:'librivox'},{id:'second',bookId:'book',title:'Second chapter',audioUrl:'https://fixture.invalid/second',durationSeconds:70,source:'librivox'}];
const envs:MediaEnvelope[]=chapters.map(c=>({envelopeId:'audiobook-catalog:'+c.id,title:c.title,artist:'Synthetic author',album:'Synthetic book',url:c.audioUrl,durationSeconds:c.durationSeconds!,provider:'local-vault',transport:'element-src',sourceId:c.id}));
let host:HTMLDivElement,root:Root;const play=vi.fn(),prime=vi.fn(),change=vi.fn(),error=vi.fn();
beforeEach(()=>{vi.clearAllMocks();effects.cached.mockReturnValue(false);effects.cache.mockResolvedValue(undefined);effects.remove.mockResolvedValue(undefined);vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);host=document.createElement('div');document.body.append(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals();});
async function mount(activeEnvelopeId:string|null){await act(async()=>root.render(React.createElement('ul',null,chapters.map((chapter,i)=>React.createElement(AudiobookChapterRow,{key:chapter.id,chapter,bookTitle:'Synthetic book',bookAuthor:'Synthetic author',envelope:envs[i],activeEnvelopeId,onPlay:play,onPrimePlay:prime,onOfflineChange:change,onError:error})))));}
const rows=()=>[...host.querySelectorAll<HTMLLIElement>('.podcasts-show-episode-row')];const activeRows=()=>rows().map((r,i)=>r.classList.contains('is-active')?i:-1).filter(i=>i>=0);
const primary=(i:number)=>rows()[i].querySelector<HTMLButtonElement>('.podcasts-show-episode-copy')!;const icon=(i:number)=>rows()[i].querySelector<HTMLButtonElement>('.podcasts-episode-play-btn')!;const offline=(i:number)=>rows()[i].querySelector<HTMLButtonElement>('.podcasts-episode-offline-btn')!;
const click=async(el:HTMLElement)=>{await act(async()=>el.click());};
describe('catalog chapter row follows confirmed playback authority',()=>{
 it('confirmed active chapter is programmatically conveyed',async()=>{await mount(envs[0].envelopeId);expect(activeRows()).toEqual([0]);expect(primary(0).getAttribute('aria-current')).toBe('true');expect(primary(1).getAttribute('aria-current')).toBeNull();});
 it('unconfirmed tap cannot mark requested chapter active while another chapter is current',async()=>{await mount(envs[0].envelopeId);await click(primary(1));expect(play).toHaveBeenCalledWith(envs[1]);expect(activeRows()).toEqual([0]);expect(primary(1).getAttribute('aria-current')).toBeNull();});
 it('failed or delayed requests do not leave persistent active markers',async()=>{await mount(null);await click(primary(0));await click(icon(1));await mount(null);expect(activeRows()).toEqual([]);expect(host.querySelectorAll('[aria-current=true]')).toHaveLength(0);});
 it('confirmed transition uniquely updates visual and accessibility state',async()=>{await mount(null);await click(primary(0));await click(primary(1));await mount(envs[1].envelopeId);expect(activeRows()).toEqual([1]);expect(primary(1).getAttribute('aria-current')).toBe('true');expect(primary(0).getAttribute('aria-current')).toBeNull();await mount(null);expect(activeRows()).toEqual([]);});
 it('both real control buttons preserve prime, play and tap feedback',async()=>{await mount(null);await click(primary(0));await click(icon(1));expect(prime.mock.calls).toEqual([[envs[0]],[envs[1]]]);expect(play.mock.calls).toEqual([[envs[0]],[envs[1]]]);expect(effects.haptic).toHaveBeenCalledTimes(2);});
 it('offline download and removal retain their callbacks and labels (fake storage only)',async()=>{await mount(null);await click(offline(0));expect(effects.cache).toHaveBeenCalledWith(envs[0]);expect(offline(0).getAttribute('aria-label')).toBe('Remove offline download');await click(offline(0));expect(effects.remove).toHaveBeenCalledWith(envs[0]);expect(offline(0).getAttribute('aria-label')).toBe('Download for offline');expect(change).toHaveBeenCalledTimes(2);expect(play).not.toHaveBeenCalled();});
});
