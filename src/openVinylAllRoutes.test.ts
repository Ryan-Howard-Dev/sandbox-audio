import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import postcss from 'postcss';

const source = readFileSync('src/sandboxLayer3.tsx','utf8');
const css = readFileSync('src/styles/openVinylShared.css','utf8');
const functionText = source.match(/function openVinylRoomTone\([\s\S]*?\n\}/)?.[0];
if (!functionText) throw new Error('Missing actual room admission source');
const js = ts.transpileModule(functionText, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
const admit = new Function(js + '\nreturn openVinylRoomTone;')() as (station:string,tv:boolean,car:boolean,tone?:'day'|'auto'|'dark')=>string|undefined;
const stations = ['home','search','discover','library','locker','podcasts','audiobooks','settings','sonic-locker','insights','dj'];
const ast = postcss.parse(css);
const carRules: Record<string, string>[] = [];
ast.walkRules(rule => {
  if (rule.selector.includes('data-ov-car-tone') && !rule.selector.includes('focus-visible')) {
    const values: Record<string,string> = {};
    rule.walkDecls(d => { values[d.prop] = d.value; });
    carRules.push(values);
  }
});
function lum(hex:string) {
  const rgb = [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
    .map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);
  return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];
}
function contrast(a:string,b:string) {const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
describe('actual whole-app Open Vinyl room admission',()=>{
  it.each(stations)('admits %s in normal and TV routes without changing selected tone', station=>{
    for(const tv of [false,true]) {
      expect(admit(station,tv,false,'day')).toBe('day');
      expect(admit(station,tv,false,'auto')).toBe('auto');
      expect(admit(station,tv,false,undefined)).toBeUndefined();
    }
  });
  it('keeps distinct Car Mode and unknown stations out of shared room',()=>{
    for(const station of [...stations,'unknown']) {
      expect(admit(station,false,true,'day')).toBeUndefined();
      expect(admit(station,false,true,'auto')).toBeUndefined();
    }
    expect(admit('unknown',true,false,'day')).toBeUndefined();
    expect(source).toContain('shell-root shell-root--car h-dvh w-full min-w-0 flex flex-col relative z-[1]" data-ov-car-tone={openVinylTone}');
    expect(source).toContain('data-open-vinyl={openVinylRoomTone(station, isTV, isCarMode, openVinylTone)}');
  });
  it('uses only exact-car colour declarations, no layout or motion changes',()=>{
    expect(carRules).toHaveLength(4);
    expect(carRules[2]).toEqual(carRules[1]);
    for (const station of stations) for (const tv of [false,true]) expect(admit(station,tv,false,'dark')).toBe('dark');
    for (const station of [...stations,'unknown']) expect(admit(station,false,true,'dark')).toBeUndefined();
    expect(admit('unknown',true,false,'dark')).toBeUndefined();
    for(const rules of carRules) expect(Object.keys(rules).every(k=>k.startsWith('--car-')||['--text-on-accent','--ov-car-focus'].includes(k))).toBe(true);
    expect(css).toContain('prefers-color-scheme: dark');
    expect(css).toContain('forced-colors: active');
    expect(carRules[3]['--car-bg']).toBe('Canvas');
    expect(carRules[3]['--text-on-accent']).toBe('HighlightText');
    expect(css).toContain('outline: 3px solid var(--ov-car-focus)');
  });
  it.each([0,1])('maintains car text, primary button and focus contrast on solid palette %s', i=>{
    const r=carRules[i];
    for(const bg of ['--car-bg','--car-surface','--car-btn-secondary']) {
      for(const fg of ['--car-text','--car-text-mid','--car-accent']) expect(contrast(r[fg],r[bg])).toBeGreaterThanOrEqual(4.5);
      for(const fg of ['--car-border','--ov-car-focus']) expect(contrast(r[fg],r[bg])).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(r['--text-on-accent'],r['--car-accent'])).toBeGreaterThanOrEqual(4.5);
  });
});
