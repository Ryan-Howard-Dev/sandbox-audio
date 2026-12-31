// @vitest-environment jsdom
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import postcss from 'postcss';
import VinylHero from './components/VinylHero';

beforeEach(()=>vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true));
afterEach(()=>vi.unstubAllGlobals());
describe('shared record uses concentric vector grooves, not crossed raster reflections',()=>{
 it.each(['home','compact','tv'] as const)('renders only fine circular outer grooves for %s, including pause',async size=>{
  const host=document.createElement('div'),root=createRoot(host);
  try {
   const render=(playing:boolean,pausedSpin=false)=>act(async()=>root.render(React.createElement(VinylHero,{title:'Synthetic silent record',size,playing,pausedSpin,showShades:true,discStyle:{'--vinyl-disc-tint':'#2bb7c4'} as React.CSSProperties})));
   await render(true);
   const disc=host.querySelector('.open-vinyl-record')!;
   expect(disc.querySelectorAll('.vinyl-disc-grooves,.vinyl-disc-sheen')).toHaveLength(0);
   const grooves=disc.querySelector('svg.vinyl-record-grooves')!;expect(grooves).not.toBeNull();
   expect(grooves.getAttribute('viewBox')).toBe('0 0 100 100');expect(grooves.getAttribute('aria-hidden')).toBe('true');
   const rings=[...grooves.children];expect(rings.length).toBeGreaterThanOrEqual(24);
   expect(rings.every(c=>c.tagName.toLowerCase()==='circle'&&c.getAttribute('cx')==='50'&&c.getAttribute('cy')==='50'&&c.getAttribute('vector-effect')==='non-scaling-stroke')).toBe(true);
   const radii=rings.map(c=>Number(c.getAttribute('r')));expect(Math.min(...radii)).toBeGreaterThan(14);expect(Math.max(...radii)).toBeLessThan(50);
   for(let i=1;i<radii.length;i++)expect(radii[i]-radii[i-1]).toBeGreaterThan(0.9);
   expect(disc.querySelector('.vinyl-disc-label--record .vinyl-record-label')).not.toBeNull();
   expect(disc.querySelector('.vinyl-disc-spindle-hole')).not.toBeNull();expect(disc.querySelector('.vinyl-record-tonearm')).not.toBeNull();
   expect(disc.querySelector('.vinyl-disc-inner')?.classList.contains('vinyl-spin')).toBe(true);
   await render(false,true);expect(disc.querySelector('svg.vinyl-record-grooves')).toBe(grooves);
   expect(disc.querySelector('.vinyl-disc-inner')?.classList.contains('vinyl-spin-paused')).toBe(true);
  }finally{await act(async()=>root.unmount());}
 });
 it('keeps circles soft, neutral, pointer-transparent and the centre label ahead of the colour surface',()=>{
  const ast=postcss.parse(readFileSync('src/components/VinylHeroMotion.css','utf8'));
  const props=(sel:string)=>{const out:Record<string,string>={};ast.walkRules(r=>{if(r.selector===sel)r.walkDecls(d=>{out[d.prop]=d.value});});return out;};
  const base='.home-vinyl-disc.vinyl-disc.open-vinyl-record';
  const rings=props(base+' .vinyl-record-grooves');
  expect(rings.stroke).toBe('currentColor');expect(rings.fill).toBe('none');expect(rings['stroke-width']).toBe('.55');
  expect(rings['pointer-events']).toBe('none');expect(rings.color).toBe('rgb(180 200 195 / .14)');expect(rings.width).toBe('100%');expect(rings.height).toBe('100%');
  expect(rings.background).toBeUndefined();expect(rings['background-image']).toBeUndefined();
  expect(Number(props(base+' .vinyl-disc-label')['z-index'])).toBeGreaterThan(7);
 });
});
