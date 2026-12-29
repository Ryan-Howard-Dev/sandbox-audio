/** @vitest-environment jsdom */
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { clearAllDownloadJobs, enqueueDownloadJob, getDownloadJobs, initJobTracks, patchDownloadJob, patchTrackDownload, removeDownloadJob, revalidateDownloadQueueAgainstLocker } from './downloadQueue';

const locker = vi.hoisted(() => ({ playable: vi.fn(), hollow: vi.fn(), recoverable: vi.fn() }));
vi.mock('./lockerStorage', () => ({
  findPlayableLockerEntryForTrack: locker.playable,
  findLockerEntryForTrackIncludingHollow: locker.hollow,
  lockerEntryHasRecoverableAudio: locker.recoverable,
}));

const create = (label: string) => {
  const j = enqueueDownloadJob({ label, artist: 'Fixture Artist', albumTitle: label, mode: 'album', tier: 'best', totalTracks: 1 });
  initJobTracks(j.id, [{ id: 't', title: label }]);
  patchTrackDownload(j.id, 't', { status: 'done', percent: 100 });
  patchDownloadJob(j.id, { status: 'done', completedTracks: 1, progress: 100 });
  return j;
};
function holdCheck() {
  let release!: (value: null) => void;
  let entered!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; });
  const gate = new Promise<null>(resolve => { release = resolve; });
  locker.playable.mockImplementationOnce(() => { entered(); return gate; });
  const operation = revalidateDownloadQueueAgainstLocker();
  return { started, operation, release: () => release(null) };
}

describe('locker revalidation merges only unchanged download jobs', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    clearAllDownloadJobs();
    locker.playable.mockReset().mockResolvedValue(null);
    locker.hollow.mockReset().mockReturnValue(null);
    locker.recoverable.mockReset().mockResolvedValue(false);
  });
  afterEach(() => { clearAllDownloadJobs(); vi.runOnlyPendingTimers(); vi.useRealTimers(); });
  it('preserves newly queued work during a suspended locker check', async () => {
    const existing = create('old');
    const held = holdCheck(); await held.started;
    const queued = enqueueDownloadJob({ label: 'new', artist: 'Fixture', mode: 'tracks', tier: 'best', totalTracks: 1 });
    held.release();
    expect(await held.operation).toBe(1);
    expect(getDownloadJobs().map(j => j.id)).toEqual([queued.id, existing.id]);
    expect(getDownloadJobs()[0].status).toBe('queued');
    expect(getDownloadJobs()[1].tracks.t.status).toBe('pending');
  });
  it('never resurrects a removed job', async () => {
    const existing = create('old');
    const held = holdCheck(); await held.started;
    removeDownloadJob(existing.id);
    held.release();
    expect(await held.operation).toBe(0);
    expect(getDownloadJobs()).toEqual([]);
  });
  it('does not overwrite a restarted job or newer track progress', async () => {
    const existing = create('old');
    const held = holdCheck(); await held.started;
    patchDownloadJob(existing.id, { status: 'downloading', progress: 41 });
    patchTrackDownload(existing.id, 't', { status: 'downloading', percent: 41 });
    const live = getDownloadJobs()[0];
    held.release();
    expect(await held.operation).toBe(0);
    expect(getDownloadJobs()[0]).toBe(live);
  });
  it('reports only one commit when two scans overlap', async () => {
    const existing = create('old');
    const held = holdCheck(); await held.started;
    expect(await revalidateDownloadQueueAgainstLocker()).toBe(1);
    held.release();
    expect(await held.operation).toBe(0);
    expect(getDownloadJobs().find(j => j.id === existing.id)?.tracks.t.status).toBe('pending');
  });
  it('does not resurrect a full queue clear', async () => {
    create('old');
    const held = holdCheck(); await held.started;
    clearAllDownloadJobs();
    held.release();
    expect(await held.operation).toBe(0);
    expect(getDownloadJobs()).toEqual([]);
  });
  it('repairs one unchanged job without overwriting a changed peer', async () => {
    const peer = create('peer'); const existing = create('old');
    const held = holdCheck(); await held.started;
    patchDownloadJob(peer.id, { status: 'downloading' });
    const live = getDownloadJobs().find(j => j.id === peer.id);
    held.release();
    expect(await held.operation).toBe(1);
    expect(getDownloadJobs().find(j => j.id === peer.id)).toBe(live);
    expect(getDownloadJobs().find(j => j.id === existing.id)?.tracks.t.status).toBe('pending');
  });
});
