import { beforeEach, describe, expect, it } from 'vitest';
import { collectPlayEventsPaged, countPlayEvents, queryPlayEventsPage, resetPlayEventsIdbForTests, writePlayEventRecordsInOneTxn, type PlayEventRecord } from './playEventsIdb';
import { installFakeIndexedDB, resetFakeIndexedDB } from './test/fakeIndexedDB';

const baseTime = 1_700_000_000_000;
function row(i: number, t: number, overrides: Partial<PlayEventRecord> = {}): PlayEventRecord {
  return {
    id: `import-${String(i).padStart(4, '0')}`, trackId: `track-${i}`, envelopeId: `track-${i}`,
    artist: 'Example', title: `Synthetic ${i}`, durationMs: 180_000, listenedMs: 60_000,
    completedPct: 33, skipped: false, repeat: false, timestamp: baseTime + t * 1000,
    sessionId: 'fixture', source: 'tier34', dedupe_key: `fixture-${i}`, origin: 'imported',
    tz_offset_minutes: 0, kind: 'music', ...overrides,
  };
}
const newestFirst = (a: PlayEventRecord, b: PlayEventRecord) =>
  b.timestamp - a.timestamp || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0);

async function check(rows: PlayEventRecord[], pageSize: number, options: Parameters<typeof collectPlayEventsPaged>[0] = {}, expected = rows.slice().sort(newestFirst)) {
  const written = await writePlayEventRecordsInOneTxn(rows);
  expect(written.written).toBe(rows.length);
  const storedBefore = await queryPlayEventsPage({ limit: 2000 });
  const pages: PlayEventRecord[][] = [];
  const out = await collectPlayEventsPaged({ pageSize, ...options, onPage: p => pages.push(p) });
  expect(out).toEqual(expected);
  expect(pages.flat()).toEqual(expected);
  expect(pages.every(p => p.length > 0 && p.length <= pageSize)).toBe(true);
  expect(new Set(out.map(r => r.id)).size).toBe(out.length);
  expect(await countPlayEvents()).toBe(rows.length);
  expect(await queryPlayEventsPage({ limit: 2000 })).toEqual(storedBefore);
}

describe('play events collection cursor', () => {
  beforeEach(() => {
    resetFakeIndexedDB();
    installFakeIndexedDB();
    resetPlayEventsIdbForTests();
  });
  it('keeps the distinct timestamp control', async () => {
    await check([50, 40, 30, 20, 10].map((t, i) => row(i, t)), 2);
  });
  it('keeps dense tied rows and older history', async () => {
    await check([50, 50, 50, 50, 50, 20].map((t, i) => row(i, t)), 2);
  });
  it('preserves a mixed timestamp page boundary', async () => {
    await check([60, 50, 50, 40, 30].map((t, i) => row(i, t)), 2);
  });
  it('preserves 407 rows across repeated timestamp boundaries and many ties', async () => {
    const rows = Array.from({ length: 407 }, (_, i) => row(i, i < 301 ? 50 : i < 351 ? 40 : 30));
    await check(rows.reverse(), 17);
  });
  it('respects a limit mid-tie and emits the final partial page', async () => {
    const rows = Array.from({ length: 13 }, (_, i) => row(i, 50));
    await check(rows, 3, { maxRows: 7 }, rows.slice().sort(newestFirst).slice(0, 7));
  });
  it('filters by identity, kind and inclusive since timestamp in newest-first order', async () => {
    const rows = [10, 50, 20, 40, 30, 50, 30, 40].map((t, i) => row(i, t, { envelopeId: i % 2 ? 'selected' : 'other', kind: i === 3 ? 'podcast' : 'music' }));
    const options = { envelopeId: 'selected', kind: 'music' as const, sinceTimestamp: baseTime + 30_000 };
    await check(rows, 1, options, rows.filter(r => r.envelopeId === options.envelopeId && r.kind === options.kind && r.timestamp >= options.sinceTimestamp).sort(newestFirst));
  });
  it('handles empty storage and a zero limit without emitting a page', async () => {
    await check([], 2);
    const rows = [row(1, 50)];
    await check(rows, 2, { maxRows: 0 }, []);
  });
  it('does not duplicate existing primary or dedupe keys and does not modify records', async () => {
    const rows = [row(1, 50), row(2, 50), row(3, 10)];
    expect((await writePlayEventRecordsInOneTxn([...rows, {...rows[0]!, dedupe_key: 'different-key'}, row(4, 50, {dedupe_key: rows[1]!.dedupe_key})])).duplicates).toBe(2);
    expect(await countPlayEvents()).toBe(3);
    expect(await collectPlayEventsPaged({pageSize: 1})).toEqual(rows.slice().sort(newestFirst));
    expect(await countPlayEvents()).toBe(3);
  });
});
