import { describe, it, expect } from 'vitest';
import type { DownloadJob, TrackDownloadState } from './downloadQueue';

import { selectTrackDownloadState as select, isTrackDownloadInFlight } from './downloadProgressView';

function state(id: string, title: string, percent = 10, status: TrackDownloadState['status'] = 'downloading'): TrackDownloadState {
  return { trackId: id, title, percent, status };
}
function job(id: string, ...states: TrackDownloadState[]): DownloadJob {
  return { id, label: 'Fictional fixture', artist: id, mode: 'tracks', tier: 'best', status: 'downloading', progress: 0, totalTracks: states.length, completedTracks: 0, startedAt: 0, tracks: Object.fromEntries(states.map(s => [s.trackId, s])) };
}
describe('read-side track identity admission', () => {
  it('exact track ID dominates title and order including terminal status', () => {
    const a = job('A', state('id-a', 'Fictional Same', 100, 'done'));
    const b = job('B', state('id-b', 'Fictional Same', 80));
    expect(select([b,a], {trackId:' id-a ',title:'different'})?.status).toBe('done');
    expect(select([a,b], {trackId:'id-b',title:'different'})?.percent).toBe(80);
  });
  it('three separate ambiguous identities never choose first by job order', () => {
    const jobs = ['a','b','c'].map((id,i)=>job(id,state(id,'Fictional Same',10+i)));
    for(const order of [jobs,[...jobs].reverse(),[jobs[1],jobs[2],jobs[0]]]) {
      expect(select(order,{title:'Fictional Same'})).toBeNull();
      expect(select(order,{trackId:'different',title:'Fictional Same'})).toBeNull();
    }
  });
  it('same identity across jobs preserves existing first matching state', () => {
    const a=job('A',state('same','Fictional Same',10)),b=job('B',state('same','Fictional Same',90));
    expect(select([a,b],{title:'Fictional Same'})?.percent).toBe(10);
    expect(select([b,a],{title:'Fictional Same'})?.percent).toBe(90);
  });
  it('same-title distinct IDs within one job are ambiguous', () => {
    expect(select([job('A',state('a','Fictional Same'),state('b','Fictional Same'))],{title:'Fictional Same'})).toBeNull();
  });
  it('exact title plus distinct feature-normalised title remains ambiguous', () => {
    const a=job('A',state('a','Fictional Song')),b=job('B',state('b','Fictional Song (feat. Guest)'));
    expect(select([a,b],{title:'Fictional Song'})).toBeNull();
    expect(select([b,a],{title:'Fictional Song (feat. Guest)'})).toBeNull();
  });
  it('different done and live same-title identities remain ambiguous', () => {
    const a=job('A',state('a','Fictional Same',100,'done')),b=job('B',state('b','Fictional Same',50));
    expect(select([a,b],{title:'Fictional Same'})).toBeNull();
  });
  it('unique case and whitespace normalised title fallback remains', () => {
    const a=job('A',state('a','  Fictional   Song  ',35));
    expect(select([a],{title:'fictional song'})?.percent).toBe(35);
  });
  it('unique explicit bracketed feature forms on either side remain valid', () => {
    const a=job('A',state('a','Fictional Song',35));
    for(const title of ['Fictional Song (feat. Guest)','Fictional Song [ft. Guest]','Fictional Song (featuring Guest)','Fictional Song (FEAT Guest)']) {
      expect(select([a],{title})?.trackId).toBe('a');
      expect(select([job('A',state('a',title))],{title:'Fictional Song'})?.trackId).toBe('a');
    }
  });
  it('feature removal preserves edition qualifier rather than merging live or remix', () => {
    const a=job('A',state('a','Fictional Song (feat. Guest) (Live)'));
    expect(select([a],{title:'Fictional Song (Live)'})?.trackId).toBe('a');
    expect(select([a],{title:'Fictional Song'})).toBeNull();
    expect(select([a],{title:'Fictional Song (Remix)'})).toBeNull();
  });
  it('ordinary word prefix and partial word prefix never infer identity', () => {
    const a=job('A',state('a','One'));
    for(const title of ['One More Time','Oneness','One (Live)','One [Remix]','One - Radio Edit'])expect(select([a],{title})).toBeNull();
    expect(select([job('A',state('a','One More Time'))],{title:'One'})).toBeNull();
  });
  it('near-feature tokens and malformed brackets do not remove title content', () => {
    const a=job('A',state('a','Fictional Song'));
    for(const title of ['Fictional Song (feather)','Fictional Song (feat. )','Fictional Song (feat. Guest]','Fictional Song [ft. Guest)','Fictional Song (feature Guest)'])expect(select([a],{title})).toBeNull();
  });
  it('feature-only title cannot establish empty identity', () => {
    expect(select([job('A',state('a','(feat. Guest)'))],{title:'[ft. Person]'})).toBeNull();
  });
  it('record prototype property not accepted as exact track state', () => {
    expect(select([job('A',state('a','Fictional Song'))],{trackId:'constructor'})).toBeNull();
    expect(select([job('A',state('a','Fictional Song'))],{trackId:'toString'})).toBeNull();
  });
  it('own exact catalog identity named constructor remains valid', () => {
    const value=state('constructor','Fictional Song');
    expect(select([job('A',value)],{trackId:'constructor'})).toBe(value);
  });
  it('inconsistent exact record key does not masquerade as matching track ID', () => {
    const wrong=job('A',state('b','Fictional Song'));wrong.tracks={a:state('b','Fictional Song')};
    expect(select([wrong],{trackId:'a'})).toBeNull();
    const correct=job('B',state('a','Fictional Song',44));
    expect(select([wrong,correct],{trackId:'a'})?.percent).toBe(44);
  });
  it('empty fallback track identity cannot authorise title progress', () => {
    expect(select([job('A',state('','Fictional Song'))],{title:'Fictional Song'})).toBeNull();
  });
  it('case-distinct catalog IDs remain distinct', () => {
    const a=job('A',state('Track','Fictional Same')),b=job('B',state('track','Fictional Same'));
    expect(select([a,b],{title:'Fictional Same'})).toBeNull();
    expect(select([a,b],{trackId:'track'})?.trackId).toBe('track');
  });
  it('selector leaves immutable job inputs untouched and only genuine in-flight returned', () => {
    const a=job('A',state('a','Fictional Song',50));Object.freeze(a.tracks.a);Object.freeze(a.tracks);Object.freeze(a);
    const before=JSON.stringify(a);const got=select([a],{title:'Fictional Song (feat. Guest)'});
    expect(got).toBe(a.tracks.a);expect(isTrackDownloadInFlight(got)).toBe(true);expect(JSON.stringify(a)).toBe(before);
  });
});
