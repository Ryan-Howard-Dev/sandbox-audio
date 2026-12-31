import {it,expect} from 'vitest';
import {selectTrackDownloadState} from './downloadProgressView';
import type {DownloadJob,TrackDownloadState} from './downloadQueue';
function state(id:string,title:string,percent:number):TrackDownloadState{return {trackId:id,title,percent,status:'downloading'}}
function job(id:string,s:TrackDownloadState):DownloadJob{return {id,label:'fixture',artist:id,mode:'tracks',tier:'best',status:'downloading',progress:0,totalTracks:1,completedTracks:0,tracks:{[s.trackId]:s},startedAt:0}}
const a=job('Artist A',state('a','Same title',10)),b=job('Artist B',state('b','Same title',90));
it('exact distinct track IDs win irrespective of title/ordering',()=>{expect(selectTrackDownloadState([b,a],{trackId:'a',title:'Same title'})?.percent).toBe(10)});
it('cross-release ambiguous title must not display another track progress',()=>{expect(selectTrackDownloadState([a,b],{trackId:'unknown',title:'Same title'})).toBeNull();expect(selectTrackDownloadState([b,a],{title:'Same title'})).toBeNull()});
it('unique feature suffix fallback remains supported',()=>{expect(selectTrackDownloadState([a],{title:'Same title (feat. Guest)'})?.trackId).toBe('a')});
it('ordinary unrelated longer title must not match a prefix',()=>{expect(selectTrackDownloadState([job('A',state('a','One',10))],{trackId:'other',title:'One More Time'})).toBeNull()});
