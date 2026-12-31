/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadLockerSyncConflicts, maybeQueueMetadataConflict, clearLockerSyncConflict, LOCKER_SYNC_CONFLICTS_EVENT, LOCKER_SYNC_CONFLICTS_KEY } from './lockerSyncConflicts';
import type { LockerEntry } from './lockerStorage';
import type { LockerSyncManifestEntry } from './lockerSync';

const local = (id = 'track-1'): LockerEntry => ({id, title:'Local title',artist:'Local artist',genre:'Fixture',durationSeconds:90,url:'blob:fixture',addedAt:100,albumName:'Local album'});
const remote = (addedAt: number, title: string, id = 'track-1'): LockerSyncManifestEntry => ({id,contentHash:'fixture-only',title,artist:'Remote artist',albumName:'Remote album',durationSeconds:95,addedAt,version:1,releaseYear:'2001'});
let changed: ReturnType<typeof vi.fn>;
beforeEach(()=>{
  localStorage.clear(); sessionStorage.clear(); vi.useFakeTimers(); vi.setSystemTime(1000);
  changed=vi.fn();window.addEventListener(LOCKER_SYNC_CONFLICTS_EVENT,changed);
});
afterEach(()=>{window.removeEventListener(LOCKER_SYNC_CONFLICTS_EVENT,changed);vi.useRealTimers()});
describe('persisted Locker conflict replay ordering',()=>{
  it('never replaces a newer unresolved remote candidate with older-but-still-newer-than-local manifest row',()=>{
    expect(maybeQueueMetadataConflict(local(),remote(300,'Newest candidate'))).toBe(true);
    const original=localStorage.getItem(LOCKER_SYNC_CONFLICTS_KEY);
    vi.setSystemTime(2000);
    expect(maybeQueueMetadataConflict(local(),remote(200,'Stale replay'))).toBe(true);
    expect(loadLockerSyncConflicts()[0].remoteRow.title).toBe('Newest candidate');
    expect(localStorage.getItem(LOCKER_SYNC_CONFLICTS_KEY)).toBe(original);
    expect(changed).toHaveBeenCalledTimes(1);
  });
  it('identical replay with reordered manifest keys does not rewrite or emit another conflict',()=>{
    const first=remote(200,'Candidate');
    expect(maybeQueueMetadataConflict(local(),first)).toBe(true);
    const original=localStorage.getItem(LOCKER_SYNC_CONFLICTS_KEY);
    vi.setSystemTime(5000);
    const replay=Object.fromEntries(Object.entries(first).reverse()) as LockerSyncManifestEntry;
    expect(maybeQueueMetadataConflict(local(),replay)).toBe(true);
    expect(loadLockerSyncConflicts()[0].detectedAt).toBe(1000);
    expect(localStorage.getItem(LOCKER_SYNC_CONFLICTS_KEY)).toBe(original);
    expect(changed).toHaveBeenCalledTimes(1);
  });
  it('newer remote still replaces existing conflict, independent track stays intact, explicit clear works',()=>{
    expect(maybeQueueMetadataConflict(local(),remote(200,'First'))).toBe(true);
    expect(maybeQueueMetadataConflict(local('track-2'),remote(230,'Second','track-2'))).toBe(true);
    vi.setSystemTime(3000);
    expect(maybeQueueMetadataConflict(local(),remote(400,'Updated'))).toBe(true);
    expect(loadLockerSyncConflicts().find(c=>c.trackId==='track-1')?.remoteTitle).toBe('Updated');
    expect(loadLockerSyncConflicts().find(c=>c.trackId==='track-1')?.detectedAt).toBe(3000);
    expect(loadLockerSyncConflicts().find(c=>c.trackId==='track-2')?.remoteTitle).toBe('Second');
    clearLockerSyncConflict('track-1');
    expect(loadLockerSyncConflicts().map(c=>c.trackId)).toEqual(['track-2']);
  });
  it('preserves equal-timestamp but differing payload semantics and fresh local metadata snapshot',()=>{
    expect(maybeQueueMetadataConflict(local(),remote(200,'First'))).toBe(true);
    expect(maybeQueueMetadataConflict(local(),remote(200,'Distinct tie'))).toBe(true);
    expect(loadLockerSyncConflicts()[0].remoteTitle).toBe('Distinct tie');
    expect(maybeQueueMetadataConflict({...local(),title:'Local changed'},remote(200,'Distinct tie'))).toBe(true);
    expect(loadLockerSyncConflicts()[0].localTitle).toBe('Local changed');
    expect(changed).toHaveBeenCalledTimes(3);
  });
  it('protects explicitly locked local metadata and preserves existing older/local matching and hollow gates',()=>{
    expect(maybeQueueMetadataConflict({...local(),userMetadataLocked:true},remote(300,'Remote'))).toBe(true);
    expect(maybeQueueMetadataConflict(local(),remote(90,'Old'))).toBe(false);
    expect(maybeQueueMetadataConflict({...local(),url:''},remote(300,'Remote'))).toBe(false);
    expect(maybeQueueMetadataConflict(local(),{...remote(300,'Local title'),artist:'Local artist',albumName:'Local album'})).toBe(false);
    expect(loadLockerSyncConflicts()).toEqual([]);expect(changed).not.toHaveBeenCalled();
  });
});
