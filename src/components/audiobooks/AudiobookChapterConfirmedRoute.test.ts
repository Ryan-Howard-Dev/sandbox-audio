// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import ts from 'typescript';
import fs from 'node:fs';
import AudiobookChapterRow from './AudiobookChapterRow';
import {catalogChapterEnvelope,type AudiobookCatalogChapter} from '../../audiobookCatalog';
import {resolveNowPlayingAuthority,shouldCommitAudibleNowPlaying} from '../../nowPlayingAuthority';
const effects=vi.hoisted(()=>({cache:vi.fn(),remove:vi.fn(),cached:vi.fn(()=>false),subscribe:vi.fn(()=>()=>{}),haptic:vi.fn()}));
vi.mock('../../streamCache',()=>({cacheEnvelopeForOffline:effects.cache,removeEnvelopeFromStreamCache:effects.remove,isEnvelopeStreamCached:effects.cached,subscribeStreamCache:effects.subscribe,}));
vi.mock('../../uiTapFeedback',()=>({tapHaptic:effects.haptic}));
const chapters:AudiobookCatalogChapter[]=[{id:'same',bookId:'librivox:book-a',title:'Same chapter title',audioUrl:'https://fixture.invalid/a',durationSeconds:60,source:'librivox'},{id:'same',bookId:'librivox:book-b',title:'Same chapter title',audioUrl:'https://fixture.invalid/b',durationSeconds:60,source:'librivox'}];
const envs=chapters.map((c,i)=>catalogChapterEnvelope(c,{title:'Fictional book '+i,author:'Synthetic author',artworkUrl:''}));
const play=vi.fn(),prime=vi.fn(),change=vi.fn(),error=vi.fn();
let host:HTMLDivElement,root:Root;
beforeEach(()=>{vi.clearAllMocks();effects.cached.mockReturnValue(false);effects.cache.mockResolvedValue(undefined);effects.remove.mockResolvedValue(undefined);vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);host=document.createElement('div');document.body.append(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals();});
async function mount(active:string|null|undefined,order=[0,1]){await act(async()=>root.render(React.createElement('ul',null,order.map(i=>React.createElement(AudiobookChapterRow,{key:envs[i].envelopeId,chapter:chapters[i],bookTitle:'Fictional book '+i,bookAuthor:'Synthetic author',envelope:envs[i],activeEnvelopeId:active,onPlay:play,onPrimePlay:prime,onOfflineChange:change,onError:error})))));}
const rows=()=>[...host.querySelectorAll<HTMLLIElement>('.podcasts-show-episode-row')];
const selected=()=>rows().map((r,i)=>r.classList.contains('is-active')?i:-1).filter(i=>i>=0);
const current=()=>rows().map((r,i)=>r.querySelector('.podcasts-show-episode-copy')?.getAttribute('aria-current')==='true'?i:-1).filter(i=>i>=0);
const primary=(i:number)=>rows()[i].querySelector<HTMLButtonElement>('.podcasts-show-episode-copy')!;
const offline=(i:number)=>rows()[i].querySelector<HTMLButtonElement>('.podcasts-episode-offline-btn')!;
const click=async(el:HTMLElement)=>{await act(async()=>el.click());};
// Bind the actual three route JSX prop expressions rather than asserting against an invented parent.
function attr(file:string,tag:string,attribute:string){
 const src=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
 const found:string[]=[];function walk(n:ts.Node){if(ts.isJsxSelfClosingElement(n)&&n.tagName.getText(src)===tag){for(const a of n.attributes.properties)if(ts.isJsxAttribute(a)&&a.name.getText(src)===attribute&&a.initializer&&ts.isJsxExpression(a.initializer)&&a.initializer.expression)found.push(a.initializer.expression.getText(src));}ts.forEachChild(n,walk);}walk(src);expect(found).toHaveLength(1);return found[0];
}
function routeId(audio:Record<string,unknown>,heldNowPlaying:{envelopeId:string}|null=null,startedInstantly=false){
 const shell=attr('src/sandboxLayer3.tsx','LazyAudiobooksView','catalogActiveEnvelopeId');
 const existingImported=attr('src/sandboxLayer3.tsx','LazyAudiobooksView','activeEnvelopeId');
 expect(existingImported).toBe('audio.envelope?.envelopeId');
 const station=attr('src/stations/AudiobooksView.tsx','AudiobookDiscoverPanel','activeEnvelopeId');
 const detail=attr('src/components/audiobooks/AudiobookDiscoverPanel.tsx','AudiobookChapterRow','activeEnvelopeId');
 expect(station).toBe('catalogActiveEnvelopeId');expect(detail).toBe('activeEnvelopeId');
 const a=audio as {envelope?:{envelopeId:string}|null,state:'Idle'|'Resolving'|'Connecting'|'Playing'|'Ready'|'Failed'};
 const nowPlayingAuthority=resolveNowPlayingAuthority({loadingEnvelopeId:a.envelope?.envelopeId,heldEnvelopeId:heldNowPlaying?.envelopeId,heldStillAudible:Boolean(heldNowPlaying),audioState:a.state,startedInstantly,loadElapsedMs:100});
 return new Function('audio','heldNowPlaying','nowPlayingAuthority','shouldCommitAudibleNowPlaying','return '+shell)(audio,heldNowPlaying,nowPlayingAuthority,shouldCommitAudibleNowPlaying) as string|null;
}
it('real catalog identity differentiates same chapter IDs across two books and reorder',async()=>{expect(envs[0].envelopeId).not.toBe(envs[1].envelopeId);await mount(envs[1].envelopeId);expect(selected()).toEqual([1]);expect(current()).toEqual([1]);await mount(envs[1].envelopeId,[1,0]);expect(selected()).toEqual([0]);expect(current()).toEqual([0]);});
it('unknown active identity plus multiple play requests never fabricates a current chapter',async()=>{await mount('audiobook-catalog:unknown');await click(primary(0));await click(primary(1));expect(selected()).toEqual([]);expect(current()).toEqual([]);expect(play.mock.calls).toEqual([[envs[0]],[envs[1]]]);expect(prime.mock.calls).toEqual([[envs[0]],[envs[1]]]);});
it('pending offline download disables only cache button, does not select tapped chapter',async()=>{let finish!:()=>void;effects.cache.mockImplementationOnce(()=>new Promise<void>(r=>{finish=r;}));await mount(envs[0].envelopeId);await click(offline(1));expect(offline(1).disabled).toBe(true);expect(primary(1).disabled).toBe(false);await click(offline(1));expect(effects.cache).toHaveBeenCalledTimes(1);expect(selected()).toEqual([0]);expect(current()).toEqual([0]);await click(primary(1));expect(play).toHaveBeenCalledWith(envs[1]);expect(selected()).toEqual([0]);await act(async()=>finish());expect(offline(1).disabled).toBe(false);expect(offline(1).getAttribute('aria-label')).toBe('Remove offline download');expect(change).toHaveBeenCalledOnce();});
it('failed offline download restores control, reports error and leaves confirmed marker',async()=>{effects.cache.mockRejectedValueOnce(new Error('fictional offline failure'));await mount(envs[0].envelopeId);await click(offline(1));expect(error).toHaveBeenCalledWith('fictional offline failure');expect(offline(1).disabled).toBe(false);expect(offline(1).getAttribute('aria-label')).toBe('Download for offline');expect(change).not.toHaveBeenCalled();expect(selected()).toEqual([0]);expect(current()).toEqual([0]);});
it('actual full route must not mark resolving request current when earlier confirmed chapter is held',async()=>{const declared=resolveNowPlayingAuthority({loadingEnvelopeId:envs[1].envelopeId,heldEnvelopeId:envs[0].envelopeId,heldStillAudible:true,audioState:'Resolving',startedInstantly:false,loadElapsedMs:100});expect(declared.source).toBe('held');expect(declared.envelopeId).toBe(envs[0].envelopeId);await mount(routeId({envelope:envs[1],state:'Resolving'}, {envelopeId:envs[0].envelopeId}));expect(selected()).toEqual([0]);expect(current()).toEqual([0]);});
it('actual route must not keep failed newly requested chapter current without audible stream',async()=>{const src=fs.readFileSync('src/sandboxLayer1.ts','utf8');const begin=src.slice(src.indexOf('const beginResolve ='),src.indexOf('const failResolve ='));const fail=src.slice(src.indexOf('const failResolve ='),src.indexOf('const stop ='));expect(begin).toContain('setEnvelope(next)');expect(begin).toContain("setState('Resolving')");expect(fail).toContain("setState('Failed')");expect(fail).not.toContain('setEnvelope(');await mount(routeId({envelope:envs[1],state:'Failed'}));expect(selected()).toEqual([]);expect(current()).toEqual([]);});
it('actual route Ready/Playing identity conveys unique current chapter',async()=>{for(const state of ['Ready','Playing']){await mount(routeId({envelope:envs[1],state}));expect(selected()).toEqual([1]);expect(current()).toEqual([1]);}});

it('initial resolving or connecting chapter without held identity never marks current',async()=>{for(const state of ['Resolving','Connecting']){await mount(routeId({envelope:envs[1],state}));expect(selected()).toEqual([]);expect(current()).toEqual([]);}});
it('failed new chapter with existing held confirmed identity preserves only held row',async()=>{await mount(routeId({envelope:envs[1],state:'Failed'}, {envelopeId:envs[0].envelopeId}));expect(selected()).toEqual([0]);expect(current()).toEqual([0]);});
it('cleared transport after stop does not retain stale held snapshot',async()=>{await mount(routeId({envelope:null,state:'Idle'}, {envelopeId:envs[0].envelopeId}));expect(selected()).toEqual([]);expect(current()).toEqual([]);});
it('same-envelope resolving retains previously confirmed chapter; same-envelope failure clears; speculative instant switch is not current',async()=>{await mount(routeId({envelope:envs[0],state:'Resolving'}, {envelopeId:envs[0].envelopeId}));expect(selected()).toEqual([0]);await mount(routeId({envelope:envs[0],state:'Failed'}, {envelopeId:envs[0].envelopeId}));expect(selected()).toEqual([]);await mount(routeId({envelope:envs[1],state:'Resolving'}, {envelopeId:envs[0].envelopeId},true));expect(selected()).toEqual([]);});
