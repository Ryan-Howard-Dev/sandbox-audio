// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import AudiobooksView from './AudiobooksView';
const scan=vi.hoisted(()=>({available:vi.fn(),permission:vi.fn(),scan:vi.fn()}));
vi.mock('../deviceMusicScan',()=>({isDeviceMusicScanAvailable:scan.available,checkDeviceMusicScanPermission:scan.permission,requestDeviceMusicScanPermission:scan.permission,scanDeviceAudiobooks:scan.scan}));
vi.mock('../audiobookMetadata',async(importOriginal)=>({...await importOriginal<typeof import('../audiobookMetadata')>(),enrichAudiobookList:async()=>new Map()}));
vi.mock('../audiobookDescription',()=>({fetchAudiobookDescription:async()=>null}));
vi.mock('../i18n',()=>({useTranslation:()=>({t:(key:string)=>key})}));
vi.mock('../components/audiobooks/DocumentShelf',async()=>{const React=await import('react');return{default:()=>React.createElement('p',{'data-route':'documents'})};});
vi.mock('../components/audiobooks/BookShelf',async()=>{const React=await import('react');return{default:()=>React.createElement('p',{'data-route':'ebooks'})};});
vi.mock('../components/audiobooks/AudiobookDiscoverPanel',async()=>{const React=await import('react');return{default:()=>React.createElement('p',{'data-route':'discover'})};});
vi.mock('../components/audiobooks/AudiobookAcquirePanel',async()=>{const React=await import('react');return{default:()=>React.createElement('p',{'data-route':'acquire'})};});
vi.mock('../components/LockerMoreMenu',async()=>{const React=await import('react');return{default:({actions}:{actions:Array<{id:string,onClick:()=>void}>})=>React.createElement('button',{'data-testid':'acquire-action',onClick:actions.find(a=>a.id==='acquire')?.onClick},'Menu Acquire')};});
const hit={id:'b1',contentUri:'content://test/book',title:'Chapter 1',artist:'Fixture Author',album:'Fixture Book',displayName:'Fixture Book.m4b',folder:'Audiobooks',path:'/Audiobooks/Fixture Book.m4b',size:99900000,durationMs:4800000,mimeType:'audio/m4b'};
let container:HTMLDivElement,root:Root;
const mainTabs=()=>Array.from(container.querySelectorAll<HTMLButtonElement>('.audiobooks-segment-bar [role=tab]'));
const groupTabs=()=>Array.from(container.querySelectorAll<HTMLButtonElement>('[aria-label="Group books by"] [role=tab]'));
const selected=(tabs:HTMLButtonElement[])=>tabs.filter(b=>b.getAttribute('aria-selected')==='true');
const tabbable=(tabs:HTMLButtonElement[])=>tabs.filter(b=>b.tabIndex===0);
async function click(el:HTMLElement){await act(async()=>el.click());}
async function press(el:HTMLElement,key:string,options:KeyboardEventInit={}){el.focus();let allowed=true;await act(async()=>{allowed=el.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true,...options}));});return allowed;}
async function mount(){root=createRoot(container);await act(async()=>root.render(React.createElement(AudiobooksView,{onPlay:vi.fn()})));}
async function openLibrary(){await click(mainTabs()[0]!);}
beforeEach(()=>{vi.clearAllMocks();(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;container=document.createElement('div');document.body.append(container);scan.available.mockReturnValue(true);scan.permission.mockResolvedValue(true);scan.scan.mockResolvedValue([hit]);});
afterEach(async()=>{await act(async()=>root.unmount());container.remove();});
describe('audiobook station keyboard tabs',()=>{
 it('main tablist has exactly one sequential focus stop matching selected route',async()=>{await mount();expect(mainTabs()).toHaveLength(4);expect(tabbable(mainTabs())).toEqual(selected(mainTabs()));});
 it('left and right wrap, focus destination, activate matching route and prevent default',async()=>{await mount();await openLibrary();expect(await press(mainTabs()[0]!,'ArrowLeft')).toBe(false);expect(document.activeElement).toBe(mainTabs()[3]);expect(selected(mainTabs())).toEqual([mainTabs()[3]]);expect(container.querySelector('[data-route=discover]')).toBeTruthy();expect(await press(mainTabs()[3]!,'ArrowRight')).toBe(false);expect(selected(mainTabs())).toEqual([mainTabs()[0]]);expect(document.activeElement).toBe(mainTabs()[0]);});
 it('Home and End focus and activate first/last visible tab',async()=>{await mount();await click(mainTabs()[1]!);await press(mainTabs()[1]!,'End');expect(selected(mainTabs())).toEqual([mainTabs()[3]]);expect(document.activeElement).toBe(mainTabs()[3]);await press(mainTabs()[3]!,'Home');expect(selected(mainTabs())).toEqual([mainTabs()[0]]);expect(document.activeElement).toBe(mainTabs()[0]);});
 it('click still selects Documents and Ebooks and updates tab stops',async()=>{await mount();await click(mainTabs()[1]!);expect(container.querySelector('[data-route=documents]')).toBeTruthy();expect(tabbable(mainTabs())).toEqual([mainTabs()[1]]);await click(mainTabs()[2]!);expect(container.querySelector('[data-route=ebooks]')).toBeTruthy();expect(selected(mainTabs())).toEqual([mainTabs()[2]]);expect(tabbable(mainTabs())).toEqual([mainTabs()[2]]);});
 it('unhandled vertical or modified keys do not consume navigation',async()=>{await mount();await openLibrary();expect(await press(mainTabs()[0]!,'ArrowDown')).toBe(true);expect(await press(mainTabs()[0]!,'ArrowRight',{altKey:true})).toBe(true);expect(selected(mainTabs())).toEqual([mainTabs()[0]]);});
 it('group tabs keyboard selection remains scoped to grouping and focus',async()=>{await mount();await openLibrary();expect(groupTabs()).toHaveLength(2);expect(tabbable(groupTabs())).toEqual([groupTabs()[0]]);await press(groupTabs()[0]!,'ArrowRight');expect(selected(groupTabs())).toEqual([groupTabs()[1]]);expect(document.activeElement).toBe(groupTabs()[1]);expect(container.textContent).toContain('Fixture Author');expect(selected(mainTabs())).toEqual([mainTabs()[0]]);await press(groupTabs()[1]!,'ArrowRight');expect(selected(groupTabs())).toEqual([groupTabs()[0]]);expect(document.activeElement).toBe(groupTabs()[0]);});
 it('Acquire remains menu-only, focus starts on transient selected tab, and click exit restores library focus',async()=>{await mount();await openLibrary();expect(mainTabs()).toHaveLength(4);await click(container.querySelector<HTMLButtonElement>('[data-testid=acquire-action]')!);expect(mainTabs()).toHaveLength(5);expect(container.querySelector('[data-route=acquire]')).toBeTruthy();expect(tabbable(mainTabs())).toEqual([mainTabs()[4]]);expect(document.activeElement).toBe(mainTabs()[4]);await click(mainTabs()[4]!);expect(mainTabs()).toHaveLength(4);expect(selected(mainTabs())).toEqual([mainTabs()[0]]);expect(document.activeElement).toBe(mainTabs()[0]);});
 it('keyboard exit from Acquire focuses surviving destination without losing the transient route gate',async()=>{await mount();await openLibrary();await click(container.querySelector<HTMLButtonElement>('[data-testid=acquire-action]')!);await press(mainTabs()[4]!,'ArrowLeft');expect(mainTabs()).toHaveLength(4);expect(selected(mainTabs())).toEqual([mainTabs()[3]]);expect(document.activeElement).toBe(mainTabs()[3]);});
});

