// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import postcss from 'postcss';
import DiscoverStationView, { type DiscoverStationViewProps } from './DiscoverStationView';
import MobileDiscoverView from './MobileDiscoverView';
import LibraryStationView from './LibraryStationView';
import { saveLibraryServers, loadLibraryServers, type LibraryServerConfig } from '../library/libraryServerSettings';

const mock=vi.hoisted(()=>({health:true,requests:[] as {url:string; body:any}[],fetch:vi.fn()}));
vi.mock('../tier34/client',()=>({tier34HealthOk:async()=>mock.health,getTier34BaseUrl:()=> 'http://fixture.invalid'}));
vi.mock('../fetchWithTimeout',()=>({fetchWithTimeout:mock.fetch}));
vi.mock('../hooks/useMobileShell',()=>({useMobileShell:()=>false}));
vi.mock('../hooks/mobileShellLayout',()=>({isNativeCapacitorNonTv:()=>false}));
// Boundary stub only: real Discover desktop/mobile tab/router components mount,
// but lazy catalogue children cannot initiate external fetches during test.
vi.mock('./discoverLazyViews',async()=>{
 const {createElement}=await import('react');
 return {
   DiscoverTabSuspense:({children}:any)=>children,
   LazyDiscoverFeedView:({onGoToExplore}:any)=>createElement('button',{onClick:onGoToExplore},'Fixture Explore'),
   LazyDiscoverExploreView:({onPickCategory}:any)=>createElement('button',{onClick:()=>onPickCategory('Jazz','genre')},'Fixture genre'),
   LazyDiscoverPlaylistsView:({onGoToLocker}:any)=>createElement('button',{onClick:onGoToLocker},'Fixture locker'),
 };
});
const track={id:'song1',title:'Silent fixture song',artist:'Fixture artist',duration:10};
const album={id:'album1',name:'Fixture album',artist:'Fixture artist'};
const jfAlbum={Id:'album1',Name:'Fixture album',AlbumArtist:'Fixture artist',Type:'MusicAlbum'};
const jfTrack={Id:'song1',Name:'Silent fixture song',AlbumArtist:'Fixture artist',Type:'Audio',RunTimeTicks:100000000,AlbumId:'album1'};
const response=(data:any)=>({ok:true,status:200,json:async()=>data});
const server=(type:LibraryServerConfig['type'],auth=false):LibraryServerConfig=>({
  id:'fixture-id',name:'Fixture server',type,baseUrl:'http://example.invalid',username:'fixture-user',password:'fixture-secret',
  ...(auth?{accessToken:'fixture-token',userId:'fixture-user-id'}:{})
});
let root:Root|null=null,container:HTMLElement;
beforeEach(()=>{
 localStorage.clear();sessionStorage.clear();mock.health=true;mock.requests=[];mock.fetch.mockReset();
 vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true);
 mock.fetch.mockImplementation(async(url:string,init:RequestInit)=>{
   const body=JSON.parse(String(init.body));mock.requests.push({url,body});
   if(url.endsWith('/api/library/ping'))return response({ok:true,...(body.kind==='jellyfin'?{accessToken:'fixture-token',userId:'fixture-user-id'}:{})});
   if(url.endsWith('/api/library/stream-url'))return response({ok:true,url:'/fixture-stream'});
   if(url.endsWith('/api/library/subsonic')){
     switch(body.endpoint){
       case 'getAlbumList2': return response({ok:true,data:{albumList2:{album:[album]}}});
       case 'getPlaylists': return response({ok:true,data:{playlists:{playlist:[{id:'pl1',name:'Fixture playlist',songCount:1}]}}});
       case 'getAlbum2': return response({ok:true,data:{album:{name:album.name,artist:album.artist,song:[track]}}});
       case 'getPlaylist': return response({ok:true,data:{playlist:{entry:[track]}}});
       case 'search2': return response({ok:true,data:{searchResult2:{album:[album],song:[track]}}});
     }
   }
   if(url.endsWith('/api/library/jellyfin')){
     expect(body.accessToken).toBe('fixture-token');expect(body.userId).toBe('fixture-user-id');
     const p=body.params;
     if(p.SearchTerm)return response({ok:true,data:{Items:[jfAlbum,jfTrack]}});
     if(p.ParentId)return response({ok:true,data:{Items:[jfTrack]}});
     if(p.IncludeItemTypes==='MusicAlbum')return response({ok:true,data:{Items:[jfAlbum]}});
     if(p.IncludeItemTypes==='Playlist')return response({ok:true,data:{Items:[{Id:'pl1',Name:'Fixture playlist',ChildCount:1}]}});
   }
   throw new Error('Unexpected test request '+url);
 });
 container=document.createElement('div');document.body.append(container);root=createRoot(container);
});
afterEach(async()=>{if(root)await act(async()=>root!.unmount());root=null;container.remove();vi.unstubAllGlobals();});
async function mount(Component:React.ComponentType<any>, props:any){
 await act(async()=>root!.render(React.createElement(Component,props)));
}
function button(label:string){
 const b=Array.from(container.querySelectorAll<HTMLButtonElement>('button')).find(b=>b.textContent?.trim()===label||b.getAttribute('aria-label')===label);
 expect(b, label).toBeTruthy();return b!;
}
async function click(b:HTMLButtonElement){await act(async()=>b.click());}
async function inputValue(input:HTMLInputElement,value:string){
 await act(async()=>{
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,value);
   input.dispatchEvent(new Event('input',{bubbles:true}));
 });
}
const discoverProps=():DiscoverStationViewProps=>({activeTab:'feed',onTabChange:vi.fn(),meshResults:[],lockerTracks:[],activeEnvelopeId:null,onPlay:vi.fn(),onPlayAlbum:vi.fn(),onPlayNext:vi.fn(),onRunSearch:vi.fn(),onGoToLocker:vi.fn(),onGoToSearch:vi.fn(),onPickExploreCategory:vi.fn(),onDiscoverDrillFromTab:vi.fn()});

describe('existing Discover route controls',()=>{
 it('desktop retains three actual tabs and feed navigation, including selected aria state',async()=>{
   const props=discoverProps();await mount(DiscoverStationView,props);
   expect(container.querySelectorAll('.discover-tab')).toHaveLength(3);
   expect(container.querySelector('[aria-current="page"]')?.textContent).toBeTruthy();
   await click(button('Fixture Explore'));expect(props.onTabChange).toHaveBeenCalledWith('explore');
   await mount(DiscoverStationView,{...props,activeTab:'explore'});
   await click(button('Fixture genre'));expect(props.onPickExploreCategory).toHaveBeenCalledWith('Jazz','genre');
 });
 it('phone keeps two tabs and playlist drill route, clearing drill state on tab navigation',async()=>{
   const props=discoverProps();await mount(MobileDiscoverView,props);
   expect(container.querySelectorAll('.discover-mobile-tab')).toHaveLength(2);
   await click(container.querySelector<HTMLButtonElement>('[data-testid="discover-tab-explore"]')!);
   expect(props.onTabChange).toHaveBeenCalledWith('explore');
   expect(props.onDiscoverDrillFromTab).toHaveBeenCalledWith(null);
   await mount(MobileDiscoverView,{...props,activeTab:'playlists'});
   expect(container.querySelectorAll('.discover-mobile-tab')).toHaveLength(0);
   await click(button('Fixture locker'));expect(props.onGoToLocker).toHaveBeenCalled();
 });
});

describe('existing Server Library actual provider flow with mock HTTP boundary; no live network',()=>{
 it('offline state remains readable and never calls provider',async()=>{
   mock.health=false;saveLibraryServers([server('navidrome')]);
   await mount(LibraryStationView,{onPlay:vi.fn(),onPlayAlbum:vi.fn()});
   expect(container.querySelector('.ov-server-library [role="status"]')).toBeTruthy();
   expect(mock.requests).toHaveLength(0);
 });
 it('empty add form retains provider and password controls',async()=>{
   await mount(LibraryStationView,{onPlay:vi.fn(),onPlayAlbum:vi.fn()});
   await click(button('Add server'));
   expect(container.querySelector('.ov-library-form select')?.textContent).toContain('Navidrome');
   expect(container.querySelector('.ov-library-form select')?.textContent).toContain('Jellyfin');
   expect(container.querySelector('input[type="password"]')).toBeTruthy();
   await click(button('Cancel'));expect(container.querySelector('.ov-library-form')).toBeNull();
   expect(mock.requests).toHaveLength(0);
 });
 it.each(['navidrome','jellyfin'] as const)('%s browse → album → play/all → search → playlist carries auth and exact IDs',async(type)=>{
   saveLibraryServers([server(type,type==='jellyfin')]);const onPlay=vi.fn(),onPlayAlbum=vi.fn();
   await mount(LibraryStationView,{onPlay,onPlayAlbum});
   expect(container.querySelector('.ov-library-album')?.textContent).toContain('Fixture album');
   if(type==='jellyfin')expect(mock.requests.some(r=>r.url.endsWith('/ping'))).toBe(false);
   else expect(mock.requests.some(r=>r.url.endsWith('/ping'))).toBe(true);
   await click(container.querySelector<HTMLButtonElement>('.ov-library-album')!);
   await click(button(type==='jellyfin'?'Silent fixture songUnknown Artist':'Silent fixture songFixture artist'));
   expect(onPlay).toHaveBeenCalledWith(expect.objectContaining({envelopeId:'library-fixture-id-song1',provider:'stream-proxy',url:'http://fixture.invalid/fixture-stream'}));
   await click(button('Play all'));
   expect(onPlayAlbum).toHaveBeenCalledWith([expect.objectContaining({envelopeId:'library-fixture-id-song1'})],false);
   expect(mock.requests.some(r=>r.body.songId==='song1')).toBe(true);
   await click(button('Back'));
   await inputValue(container.querySelector<HTMLInputElement>('input')!,'needle');
   await act(async()=>container.querySelector('form')!.dispatchEvent(new Event('submit',{bubbles:true,cancelable:true})));
   expect(mock.requests.some(r=>r.body.params?.query==='needle'||r.body.params?.SearchTerm==='needle')).toBe(true);
   expect(container.querySelector('.ov-library-list')?.textContent).toContain('Silent fixture song');
   await click(button('Back'));
   await click(button('Fixture playlist1 tracks'));
   expect(container.querySelector('.ov-library-list')?.textContent).toContain('Silent fixture song');
   expect(mock.requests.some(r=>r.body.params?.id==='pl1'||r.body.params?.ParentId==='pl1')).toBe(true);
 });
 it('fresh Jellyfin auth persists only the fixture token and uses it for browsing',async()=>{
   saveLibraryServers([server('jellyfin')]);
   await mount(LibraryStationView,{onPlay:vi.fn(),onPlayAlbum:vi.fn()});
   expect(mock.requests.some(r=>r.url.endsWith('/ping')&&r.body.kind==='jellyfin')).toBe(true);
   expect(loadLibraryServers()[0]).toMatchObject({accessToken:'fixture-token',userId:'fixture-user-id'});
   expect(mock.requests.some(r=>r.url.endsWith('/jellyfin')&&r.body.accessToken==='fixture-token')).toBe(true);
 });
});

describe('Open Vinyl station CSS scope',()=>{
 it('parses all rules and never leaks into other themes/routes',()=>{
   const ast=postcss.parse(readFileSync(resolve(process.cwd(),'src/stations/DiscoverLibraryOpenVinyl.css'),'utf8'));
   let rules=0;ast.walkRules(r=>{expect(r.selector).toContain('.shell-root');expect(r.selector).toContain('data-open-vinyl');expect(r.selector).toMatch(/discover-page|discover-mobile-header|ov-server-library/);rules++});expect(rules).toBeGreaterThan(25);
   const selector=ast.nodes.find(r=>r.type==='rule')!.selector;
   const fixture=document.createElement('div');fixture.innerHTML='<div class="shell-root"><div class="discover-page"></div><div class="ov-server-library"></div><div class="other-page"></div></div>';
   const shell=fixture.querySelector('.shell-root')!;
   for(const mode of ['day','auto','custom','off']){shell.setAttribute('data-open-vinyl',mode);expect(fixture.querySelectorAll(selector).length).toBe(mode==='day'||mode==='auto'?2:0)}
 });
});
