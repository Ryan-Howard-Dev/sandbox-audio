// @vitest-environment jsdom
import { afterEach,beforeEach,describe,expect,it,vi } from 'vitest';
import React,{act,useEffect,useState} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import { catalogChapterEnvelope,type AudiobookCatalogBook,type AudiobookCatalogChapter } from '../../audiobookCatalog';
import {parsePodcastFeedXml} from '../../podcastRss';
import {searchRssFeed} from '../../../tier34-server/lib/audiobookRssCore';
import {proxiedArtworkUrl} from '../../displaySanitize';

type Cover={raw?:string;display?:string};
function loadExactSource(){
 const text=readFileSync('src/components/audiobooks/AudiobookDiscoverPanel.tsx','utf8');
 const hook=text.slice(text.indexOf('function useAudiobookCover('),text.indexOf('\nfunction BookCard('));
 const resolver=text.slice(text.indexOf('const GENERIC_AUTHOR_RE'),text.indexOf('/** Rotating pool of popular audiobook topics'));
 const js=ts.transpileModule(resolver+'\n'+hook+'\nexports.useAudiobookCover=useAudiobookCover;exports.resolveAudiobookCover=resolveAudiobookCover;', {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const exports={} as {useAudiobookCover:(book:AudiobookCatalogBook|null)=>Cover;resolveAudiobookCover:(title:string,author:string)=>Promise<string|undefined>};
 new Function('exports','useState','useEffect','proxiedArtworkUrl',js)(exports,useState,useEffect,proxiedArtworkUrl);
 return exports;
}

const book=(id:string,title:string,author:string,artworkUrl?:string):AudiobookCatalogBook=>({id:'rss:'+id,sourceId:id,title,author,source:'rss',artworkUrl});
const chapter=(b:AudiobookCatalogBook):AudiobookCatalogChapter=>({id:'ch1',bookId:b.id,title:'Chapter One',source:'rss',audioUrl:'https://fixture.invalid/silent.mp3'});
const doc=(title:string,author:string,cover_i:number)=>({title,author_name:[author],cover_i});
const response=(docs:unknown[])=>new Response(JSON.stringify({docs}));
const lookup=(id:number)=>'https://covers.openlibrary.org/b/id/'+id+'-L.jpg';
let source:ReturnType<typeof loadExactSource>,host:HTMLDivElement,root:Root,fetchMock:ReturnType<typeof vi.fn>,renders:{id:string;art?:string;envArt?:string}[];
beforeEach(()=>{
 source=loadExactSource();renders=[];host=document.createElement('div');document.body.append(host);root=createRoot(host);
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);fetchMock=vi.fn();vi.stubGlobal('fetch',fetchMock);
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals();});

function Harness({selected}:{selected:AudiobookCatalogBook}){
 const cover=source.useAudiobookCover(selected);
 const b=cover.raw?{...selected,artworkUrl:cover.raw}:selected;
 renders.push({id:selected.id,art:cover.raw,envArt:catalogChapterEnvelope(chapter(b),b).artworkUrl});
 return React.createElement('div',null,cover.display??'generic');
}
const mount=async(b:AudiobookCatalogBook)=>{await act(async()=>root.render(React.createElement(Harness,{selected:b})));};
const last=()=>renders.at(-1)!;

describe('catalog cover identity and playback envelope',()=>{
 it('rejects unrelated ranked result for a feed-mapped one-chapter book',async()=>{
  const xml='<rss version="2.0"><channel><title>Clockwork River</title><item><title>Chapter One</title><guid>one</guid><enclosure url="https://fixture.invalid/silent.mp3" type="audio/mpeg"/></item></channel></rss>';
  const parsed=parsePodcastFeedXml(xml,'https://fixture.invalid/book.xml');
  const hit=searchRssFeed({feedId:parsed.subscription.id,feedUrl:parsed.subscription.feedUrl,title:parsed.subscription.title,episodes:parsed.episodes.map(e=>({id:e.id,guid:e.guid??e.id,title:e.title,audioUrl:e.audioUrl}))},'Clockwork River','anthology',{kind:'anthology',url:parsed.subscription.feedUrl,label:parsed.subscription.title})[0]!;
  expect(hit.title).toBe('Chapter One');expect(hit.author).toBe('Clockwork River');expect(hit.artworkUrl).toBeUndefined();
  fetchMock.mockResolvedValue(response([doc('Unrelated Orchard','Different Writer',11)]));
  await mount(hit);expect(last()).toMatchObject({id:hit.id,art:undefined,envArt:undefined});expect(host.textContent).toBe('generic');
 });
 it('does not accept wrong author same-title or authorless title-only fallback',async()=>{
  fetchMock.mockResolvedValue(response([doc('Clockwork River','Different Writer',21)]));
  expect(await source.resolveAudiobookCover('Clockwork River','Matching Writer')).toBeUndefined();
  expect(await source.resolveAudiobookCover('Clockwork River','Unknown')).toBeUndefined();
  expect(fetchMock.mock.calls.length).toBe(1);
 });
 it('does not use unrelated top rank; chooses an exact title and author from later ranked result',async()=>{
  fetchMock.mockResolvedValue(response([doc('Other River','Matching Writer',31),doc('Clockwork River','Matching Writer',32)]));
  expect(await source.resolveAudiobookCover('Clockwork River','Matching Writer')).toBe(lookup(32));
  expect(await source.resolveAudiobookCover('Clockwork River','Matching Writer')).toBe(lookup(32));
  expect(fetchMock).toHaveBeenCalledTimes(1);
 });
 it('rejects ambiguous same identity with different cover ids and malformed id',async()=>{
  fetchMock.mockResolvedValueOnce(response([doc('Clockwork River','Matching Writer',41),doc('Clockwork River','Matching Writer',42)]));
  expect(await source.resolveAudiobookCover('Clockwork River','Matching Writer')).toBeUndefined();
  fetchMock.mockResolvedValue(response([doc('Other River','Matching Writer',-9)]));
  expect(await source.resolveAudiobookCover('Other River','Matching Writer')).toBeUndefined();
 });
 it('explicit source artwork wins and never carries stale previous book at render or playback',async()=>{
  const a=book('a','Clockwork River','Matching Writer','https://fixture.invalid/original-a.jpg');
  const b=book('b','New River','Matching Writer','https://fixture.invalid/original-b.jpg');
  await mount(a);expect(last().envArt).toBe(a.artworkUrl);
  await mount(b);
  expect(renders.filter(r=>r.id===b.id).every(r=>r.art===b.artworkUrl&&r.envArt===b.artworkUrl)).toBe(true);
  expect(fetchMock).not.toHaveBeenCalled();
 });
 it('resolved previous artwork and delayed result cannot bleed into newly selected no-cover book',async()=>{
  const a=book('a','Clockwork River','Matching Writer'),b=book('b','New River','Matching Writer');
  fetchMock.mockResolvedValueOnce(response([doc(a.title,a.author,51)]));
  let done!:(r:Response)=>void;fetchMock.mockImplementationOnce(()=>new Promise<Response>(resolve=>{done=resolve;}));
  await mount(a);expect(last().envArt).toBe(lookup(51));
  await mount(b);expect(renders.filter(r=>r.id===b.id).every(r=>r.art===undefined&&r.envArt===undefined)).toBe(true);
  const c=book('c','Third River','Matching Writer','https://fixture.invalid/original-c.jpg');
  await mount(c);await act(async()=>done(response([doc(b.title,b.author,52)])));
  expect(renders.filter(r=>r.id===c.id).every(r=>r.art===c.artworkUrl&&r.envArt===c.artworkUrl)).toBe(true);
 });
});
