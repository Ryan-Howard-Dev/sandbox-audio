import {describe,expect,it} from 'vitest';
import {selectTrackDownloadState as select,isTrackDownloadInFlight,selectCollectionDownloadProgress} from './downloadProgressView';
import type {DownloadJob,TrackDownloadState} from './downloadQueue';
const state=(trackId:string,title:string,percent=10,status:TrackDownloadState['status']='downloading'):TrackDownloadState=>({trackId,title,percent,status});
const job=(id:string,...tracks:TrackDownloadState[]):DownloadJob=>({id,label:'Fictional',artist:id,mode:'tracks',tier:'best',status:'downloading',progress:0,totalTracks:tracks.length,completedTracks:0,startedAt:0,tracks:Object.fromEntries(tracks.map(s=>[s.trackId,s]))});
describe('independent track progress identity',()=>{
 it('six permutations of exact identity amid feature-normalised ambiguity',()=>{
  const a=job('a',state('a','Fictional Title (feat. X)',10)),b=job('b',state('b','Fictional Title [ft. Y]',20)),c=job('c',state('c','Fictional Title',30));
  for(const order of [[a,b,c],[a,c,b],[b,a,c],[b,c,a],[c,a,b],[c,b,a]]){expect(select(order,{title:'Fictional Title'})).toBeNull();expect(select(order,{trackId:'b',title:'unrelated'})).toBe(b.tracks.b);}
 });
 it('duplicate same ID plus distinct third identity is ambiguous despite duplicate order',()=>{
  const a=job('j1',state('one','Fictional Title',10)),b=job('j2',state('one','Fictional Title',50)),c=job('j3',state('two','Fictional Title',30));
  expect(select([a,b,c],{title:'Fictional Title'})).toBeNull();expect(select([a,b,c],{trackId:'one'})).toBe(a.tracks.one);
 });
 it('empty selector and empty title never establish identity',()=>{
  const jobs=[job('j',state('one','  '))];for(const selector of [{},{title:undefined},{title:null},{title:''},{title:'  '},{trackId:'  ',title:'\t'}])expect(select(jobs,selector)).toBeNull();
  expect(select([],{trackId:'one',title:'Fictional'})).toBeNull();
 });
 it('exact ID survives empty or absent title',()=>{
  const j=job('j',state('one','',60));expect(select([j],{trackId:'one',title:''})).toBe(j.tracks.one);
  expect(select([j],{trackId:'one'})).toBe(j.tracks.one);
 });
 it('explicit feature variations preserve non-feature edition suffix',()=>{
  const j=job('j',state('one','Fictional Title (FEAT. Guest) - Radio Edit',44));
  expect(select([j],{title:'Fictional Title [featuring Another] - Radio Edit'})).toBe(j.tracks.one);
  expect(select([j],{title:'Fictional Title - Album Edit'})).toBeNull();
 });
 it('malformed feature and plain credit do not erase non-title tokens',()=>{
  const j=job('j',state('one','Fictional Title',44));for(const title of ['Fictional Title feat. Guest','Fictional Title (ft. Guest','Fictional Title (feat. Guest) extra','Fictional Title (featuring)','Fictional Title [feat.  ]'])expect(select([j],{title})).toBeNull();
 });
 it('titles with ordinary bracketed qualifier and prefix stay different',()=>{
  const j=job('j',state('one','Fictional Title [Studio]',44));for(const title of ['Fictional Title','Fictional Title [Live]','Fictional Title [Studio] Extended','Fictional'])expect(select([j],{title})).toBeNull();
 });
 it('no titles or track map never fabricate progress',()=>{
  const j=job('j',state('one','Fictional Title'));(j as any).tracks=undefined;expect(select([j],{trackId:'one',title:'Fictional Title'})).toBeNull();
  const x=job('x',state('two','Fictional Title'));(x.tracks.two as any).title=undefined;expect(select([x],{title:'Fictional Title'})).toBeNull();
 });
 it('empty fallback IDs and terminal identities preserve safe outcomes',()=>{
  const empty=job('j',state('  ','Fictional Title',88));expect(select([empty],{title:'Fictional Title'})).toBeNull();
  const terminal=job('t',state('done','Fictional Title',100,'done'));expect(isTrackDownloadInFlight(select([terminal],{trackId:'done'}))).toBe(false);
 });
 it('ordinary aggregate progress and immutability remain unchanged',()=>{
  const j=job('j',state('a','Fictional A',100,'done'),state('b','Fictional B',30));j.albumId='fixture-album';const snapshot=JSON.stringify(j);
  expect(selectCollectionDownloadProgress([j],{albumId:'fixture-album'})).toMatchObject({percent:65,total:2,completed:1,active:true});
  expect(select([j],{trackId:'b'})?.percent).toBe(30);expect(JSON.stringify(j)).toBe(snapshot);
 });
});
