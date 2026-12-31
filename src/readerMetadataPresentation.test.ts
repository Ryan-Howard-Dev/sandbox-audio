/** @vitest-environment jsdom */
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {describe,it,expect,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {THEME_PRESETS} from './themePresets';
import DocumentShelf from './components/audiobooks/DocumentShelf';

const mocks=vi.hoisted(()=>{
  const doc={id:'fixture-doc',name:'field-notes.txt',addedAt:1,chunkCount:2,estimatedSeconds:18,text:'Section one.\n\nSection two.'};
  return {doc, options:undefined as any, play:vi.fn(),pause:vi.fn(),stop:vi.fn(),resume:vi.fn()};
});
vi.mock('./documentLibrary',async (importOriginal)=>({
  ...await importOriginal<typeof import('./documentLibrary')>(),
  listDocuments:async()=>[mocks.doc],getDocument:async()=>mocks.doc,deleteDocument:vi.fn(),saveDocument:vi.fn(),
  newDocumentId:()=>'',pastedDocumentName:()=>'',documentDisplayName:(name:string)=>name.replace(/\.txt$/,'')
}));
vi.mock('./documentExtract',()=>({SUPPORTED_DOCUMENT_ACCEPT:'.txt',supportedDocumentFormatLabels:()=>['TXT'],extractDocumentText:vi.fn()}));
vi.mock('./nativeTextToSpeech',()=>({isNativeTextToSpeechAvailable:async()=>false,createNativeTextToSpeechPort:vi.fn()}));
vi.mock('./narrationReader',()=>({
 createWebSpeechPort:()=>({}),isNarrationSpeechAvailable:()=>true,
 createNarrationReader:(_chunks:any, _port:any, opts:any)=>{
   mocks.options=opts;
   return {play:()=>{mocks.play();opts.onStateChange('speaking')},pause:()=>{mocks.pause();opts.onStateChange('paused')},stop:mocks.stop,resume:mocks.resume};
 }
}));
vi.mock('./components/audiobooks/useNarrationVoices',()=>({useNarrationVoices:()=>({speechAvailable:true,voices:[],voiceId:'',chooseVoice:vi.fn()})}));
vi.mock('./i18n',()=>({useTranslation:()=>({t:(key:string,p:any)=>key==='audiobooks.docPosition'?`Part ${p.index} of ${p.total}`:key==='audiobooks.docParts'?`${p.count} parts`:key==='audiobooks.docLeft'?'left':p?.defaultValue??key})}));

const css=readFileSync('src/index.css','utf8');
const rule=css.match(/(?:^|\n)(\.audiobook-doc-meta\s*\{[^}]+\})/);
const rgb=(hex:string)=>hex.slice(1).match(/../g)!.map(x=>parseInt(x,16));
const lum=(rgbv:number[])=>rgbv.map(x=>x/255).map(x=>x<=0.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
const contrast=(a:number[],b:number[])=>{const l=[lum(a),lum(b)].sort((x,y)=>x-y);return (l[1]+.05)/(l[0]+.05)};
describe('document metadata shared visual regression',()=>{
 it('uses one-rem readable type, wrapping and native theme mid-contrast token',()=>{
  expect(rule).not.toBeNull(); const sheet=document.createElement('style'); sheet.textContent=rule![1]; document.head.appendChild(sheet);
  const actual=sheet.sheet!.cssRules[0] as CSSStyleRule;
  expect(actual.style.getPropertyValue('font-size')).toBe('1rem');
  expect(actual.style.getPropertyValue('line-height')).toBe('1.45');
  expect(actual.style.getPropertyValue('overflow-wrap')).toBe('anywhere');
  expect(actual.style.getPropertyValue('color')).toBe('var(--text-mid)');
  sheet.remove();
 });
 it('has at least 4.5:1 text-mid contrast for normal text against each preset surface and its 70/60% blended void backdrop',()=>{
  let oldMin=Infinity,newMin=Infinity;
  for(const p of THEME_PRESETS){
    const s=p.shell, fg=rgb(s.textMid), old=rgb(s.textDim), bg=rgb(s.bgSurface),v=rgb(s.bgVoid);
    for(const coverage of [1,.7,.6]){
      const mixed=bg.map((x,i)=>x*coverage+v[i]*(1-coverage));
      const ratio=contrast(fg,mixed);
      oldMin=Math.min(oldMin,contrast(old,mixed));newMin=Math.min(newMin,ratio);
      expect(ratio,p.toneKey).toBeGreaterThanOrEqual(4.5);
    }
  }
  console.log('Preset contrast minima old/new:',oldMin.toFixed(2),newMin.toFixed(2),'themes:',THEME_PRESETS.length);
 });
 it('mounts actual Documents shelf and updates existing progress label and transport without requesting speech audio',async()=>{
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT=true;
  const node=document.createElement('div');document.body.appendChild(node);
  const page=createRoot(node);
  await act(async()=>{page.render(React.createElement(DocumentShelf));});
  const open=node.querySelector('.audiobook-doc-open') as HTMLButtonElement;
  expect(open.querySelector('.audiobook-doc-meta')?.textContent).toContain('2 parts');
  await act(async()=>{open.click()});
  const progress=node.querySelector('.audiobook-doc-now .audiobook-doc-meta');
  expect(progress?.textContent).toMatch(/Part 1 of \d+/);
  expect(mocks.play).toHaveBeenCalledOnce();
  const pause=node.querySelector('button[aria-label="player.pause"]') as HTMLButtonElement;
  expect(pause).not.toBeNull(); await act(async()=>{pause.click()});
  expect(mocks.pause).toHaveBeenCalledOnce();
  expect(node.querySelector('button[aria-label="player.play"]')).not.toBeNull();
  await act(async()=>{page.unmount()});node.remove();
 });
});
