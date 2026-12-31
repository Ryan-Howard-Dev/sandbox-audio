import { describe,it,expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import React from 'react';
import ts from 'typescript';
import postcss from 'postcss';
const read=(n:string)=>readFileSync(n,'utf8');
const keys=['login.appName','onboarding.welcome.headline','onboarding.welcome.mobileBody','onboarding.welcome.desktopBody','onboarding.cast.chromecastHint','onboarding.cast.hint','home.welcomeTagline','settings.about.title'];
function loadComponent(path:string,tone?:'day'|'auto') {
 const code=ts.transpileModule(read(path),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.React,esModuleInterop:true}}).outputText;
 const exports:Record<string,any>={};
 new Function('require','exports',code)((n:string)=>{
  if(n==='react')return React;
  if(n.endsWith('.css'))return {};
  if(n.includes('useSupportingOpenVinylTone'))return {readSupportingOpenVinylTone:()=>tone,useSupportingOpenVinylTone:()=>tone};
  throw new Error('Unexpected component dependency '+n);
 },exports);
 return exports;
}
function elements(node:any):any[] {if(!React.isValidElement(node))return [];return [node,...React.Children.toArray((node.props as any).children).flatMap(elements)];}
function lum(hex:string){const rgb=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];}
function cr(a:string,b:string){const x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
describe('residual default recovery presentation',()=>{
 it.each(['day','auto',undefined] as const)('actual error boundary %s keeps retry and diagnostic message',tone=>{
  const Boundary=loadComponent('src/components/AppErrorBoundary.tsx',tone).default;
  const instance=new Boundary({label:'fixture',children:React.createElement('span',null,'healthy')});
  expect(instance.render().props.children).toBe('healthy');
  instance.state=Boundary.getDerivedStateFromError(new Error('exact fixture error'));
  const node=instance.render();const all=elements(node);
  expect(node.props['data-ov-recovery-tone']).toBe(tone);
  expect(all.some(e=>e.type==='p'&&e.props.children==='Sandbox Audio')).toBe(true);
  expect(all.some(e=>e.type==='pre'&&e.props.children==='exact fixture error')).toBe(true);
  let observed:any;instance.setState=(x:any)=>{observed=x;};all.find(e=>e.type==='button'&&e.props.children==='Try again').props.onClick();
  expect(observed).toEqual({error:null});
  expect(all.some(e=>e.type==='button'&&e.props.children==='Reload')).toBe(true);
 });
 it('actual loading status keeps busy/name and admitted tone',()=>{
  const F=loadComponent('src/shell/StationChunkFallback.tsx','day').StationChunkFallback;
  const n=F();expect(n.props['aria-busy']).toBe('true');expect(n.props['aria-label']).toBe('Loading');expect(n.props['data-ov-recovery-tone']).toBe('day');
 });
 it('day, auto-dark and manual-dark contrast and forced colours on recovery/feedback only',()=>{
  const ast=postcss.parse(read('src/components/RecoveryOpenVinyl.css'));
  type Palette=Record<string,string>;
  const contexts=new Map<string,Palette>();
  const commonSurface='.ov-recovery-surface:is([data-ov-recovery-tone="day"],[data-ov-recovery-tone="auto"],[data-ov-recovery-tone="dark"])';
  const commonToast='.shell-root:is([data-open-vinyl="day"],[data-open-vinyl="auto"],[data-open-vinyl="dark"]) .download-error-toast';
  const toneSurface=(tone:string)=>`.ov-recovery-surface[data-ov-recovery-tone="${tone}"]`;
  const toneToast=(tone:string)=>`.shell-root[data-open-vinyl="${tone}"] .download-error-toast`;
  ast.walkRules(rule=>{
   expect(rule.selector).toMatch(/ov-recovery-surface|download-error-toast/);
   const m:Palette={};rule.walkDecls(d=>{if(d.prop.startsWith('--recovery-'))m[d.prop]=d.value;});
   if(!m['--recovery-bg'])return;
   const selectors=rule.selectors.map(s=>s.trim()).sort();
   const sameSelectors=(a:string,b:string)=>JSON.stringify(selectors)===JSON.stringify([a,b].sort());
   const media=rule.parent?.type==='atrule' && rule.parent.name==='media' ? rule.parent.params.trim():undefined;
   let context:string;
   if(rule.parent?.type==='root' && sameSelectors(commonSurface,commonToast))context='day';
   else if(media==='(prefers-color-scheme: dark)' && sameSelectors(toneSurface('auto'),toneToast('auto')))context='auto-dark';
   else if(rule.parent?.type==='root' && sameSelectors(toneSurface('dark'),toneToast('dark')))context='manual-dark';
   else if(media==='(forced-colors: active)' && sameSelectors(commonSurface,commonToast))context='forced-colours';
   else throw new Error('Unexpected palette admission: '+rule.selector+' '+media);
   expect(contexts.has(context)).toBe(false);contexts.set(context,m);
  });
  expect([...contexts.keys()].sort()).toEqual(['auto-dark','day','forced-colours','manual-dark']);
  const day=contexts.get('day')!,autoDark=contexts.get('auto-dark')!,manualDark=contexts.get('manual-dark')!;
  expect(manualDark).toEqual(autoDark);expect(day['--recovery-bg']).not.toBe(autoDark['--recovery-bg']);
  for(const m of [day,autoDark,manualDark]){
   for(const bg of ['--recovery-bg','--recovery-surface']){
    for(const fg of ['--recovery-text','--recovery-mid','--recovery-danger','--recovery-action'])expect(cr(m[fg],m[bg])).toBeGreaterThanOrEqual(4.5);
    for(const fg of ['--recovery-focus','--recovery-line'])expect(cr(m[fg],m[bg])).toBeGreaterThanOrEqual(3);
   }
   expect(cr(m['--recovery-on-action'],m['--recovery-action'])).toBeGreaterThanOrEqual(4.5);
  }
  expect(contexts.get('forced-colours')).toEqual({
   '--recovery-bg':'Canvas','--recovery-surface':'Canvas','--recovery-text':'CanvasText','--recovery-mid':'CanvasText',
   '--recovery-action':'Highlight','--recovery-focus':'Highlight','--recovery-line':'ButtonText',
   '--recovery-on-action':'HighlightText','--recovery-danger':'CanvasText',
  });
 });
 it('visible title, missing-root fallback and installer prose are Audio; old shortcut remains accurate',()=>{
  expect(read('src/buildId.ts')).toContain('Sandbox Audio [${BUILD_ID}]');
  expect(read('src/main.tsx')).toContain('Sandbox Audio: missing #root element.');
  const installer=read('src-tauri/nsis/English.nsh');expect(installer).toContain('Welcome to Sandbox Audio Setup');expect(installer).toContain('music, podcasts and audiobooks');expect(installer).toContain('existing Sandbox Music Start Menu entry');
 });
 it('all actual locale display-name keys are coherent, not storage paths',()=>{
  const files=readdirSync('src/i18n/locales').filter(f=>f.endsWith('.json'));expect(files).toHaveLength(19);
  for(const file of files){const d=JSON.parse(read('src/i18n/locales/'+file));for(const key of keys){let v:any=d;for(const part of key.split('.'))v=v?.[part];if(typeof v==='string')expect(v).not.toContain('Sandbox Music');}}
 });
});
