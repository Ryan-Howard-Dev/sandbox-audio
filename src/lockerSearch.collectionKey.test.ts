import { describe, it } from 'vitest';
import assert from 'node:assert/strict';
import { processLockerSearchHits } from './lockerSearch';
import type { Tier34SearchHit } from './tier34/client';

function hit(id: string, artist: string, album: string, rg?: string): Tier34SearchHit {
  return {
    id,
    envelopeId: id,
    hash: id,
    title: `Fictional ${id}`,
    artist,
    album,
    source: 'local-device',
    ...(rg === undefined ? {} : { musicbrainzReleaseGroupId: rg }),
  };
}

// Independent expectation: deliberate whitespace/blank values use the same
// documented grouping identity, while tagged releases never join legacy groups.
function expectedKey(row: Tier34SearchHit): string {
  const group = row.musicbrainzReleaseGroupId?.trim();
  if (group) return 'rg:' + group;
  return ['album:' + (row.artist.trim() || 'Unknown Artist').toLowerCase(),
    (row.album?.trim() || 'Unknown Album').toLowerCase()].join('::');
}

function verify(rows: Tier34SearchHit[]) {
  const result = processLockerSearchHits(rows);
  const byKey = new Map<string, Tier34SearchHit[]>();
  for (const row of rows) {
    const k = expectedKey(row);
    byKey.set(k, [...(byKey.get(k) ?? []), row]);
  }
  assert.equal(result.tracks, rows);
  assert.equal(result.totalHits, rows.length);
  assert.deepEqual(result.collections.map((g) => g.collectionKey), [...byKey.keys()]);
  for (const collection of result.collections) {
    const expected = byKey.get(collection.collectionKey)!;
    assert.equal(collection.trackCount, expected.length);
    assert.deepEqual(collection.tracks, expected);
    collection.tracks.forEach((row, i) => assert.equal(row, expected[i]));
    const editionRows = collection.albums.flatMap((a) => a.hits);
    assert.deepEqual(editionRows.map((x) => x.envelopeId).sort(),
      expected.map((x) => x.envelopeId).sort());
    for (const edition of collection.albums) assert.equal(edition.trackCount, edition.hits.length);
  }
  const all = result.collections.flatMap((g) => g.tracks);
  assert.deepEqual(all.map((x) => x.envelopeId).sort(), rows.map((x) => x.envelopeId).sort());
}

const fixtures: Array<[string, Tier34SearchHit[]]> = [
  ['padded legacy metadata', [hit('1', ' Artist ', ' Album ')]],
  ['empty artist and album', [hit('1', '', '')]],
  ['tagged and legacy same album', [hit('1', 'Artist', 'Album', 'group-1'), hit('2', 'Artist', 'Album')]],
  ['whitespace-only release group', [hit('1', ' Artist ', ' Album ', '   '), hit('2', 'Artist', 'Album')]],
  ['ordinary legacy group and distinct tagged release', [hit('1','Artist','Album'), hit('2','Artist','Album'),
    hit('3','Artist','Second',' group-2 ')]],
  ['tagged multi-edition rows and legacy lookalike', [hit('1','Artist','Album','g'),
    hit('2','Other','Album deluxe','g'), hit('3','Artist','Album')]],
];

describe('locker search canonical collection membership', () => {
  for (const [name, rows] of fixtures) it(name, () => verify(rows));
  it('partitions 300 seeded metadata fixtures with stable row identity and order', () => {
    let state = 0x51c0ffee;
    const next = () => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) >>> 8);
    const artists = ['Artist',' Artist ','','  ','ARTIST','Other'];
    const albums = ['Album',' Album ','','  ','ALBUM','Second'];
    const groups = [undefined,'','  ','g',' g ','h'];
    for (let n=0;n<300;n++) {
      const rows = Array.from({length: 1 + next()%12}, (_, i) =>
        hit(`${n}-${i}`, artists[next()%artists.length]!, albums[next()%albums.length]!,
          groups[next()%groups.length]));
      verify(rows);
    }
  });
});
