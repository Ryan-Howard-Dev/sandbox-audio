// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LockerEntry } from '../lockerStorage';
import { useCollectionIntelligence, type UseCollectionIntelligenceResult } from './useCollectionIntelligence';

const mocks = vi.hoisted(() => {
  const state = { prefs: {} as Record<string, string>, response: { hashes: 5 } };
  const buildAlbumCollections = vi.fn((entries: unknown[], _meta?: unknown, prefs = state.prefs) => [{ entries, prefs }]);
  const buildCanonicalAlbums = vi.fn((collections: unknown[]) => collections.map((c) => ({ c })));
  const buildCanonicalArtists = vi.fn((entries: unknown[]) => {
    buildAlbumCollections(entries);
    return entries.map((e) => ({ e }));
  });
  const computeCollectionStats = vi.fn((_entries: unknown, _collections: unknown, graphStats: unknown) => ({ graphStats }));
  return { state, buildAlbumCollections, buildCanonicalAlbums, buildCanonicalArtists, computeCollectionStats };
});
vi.mock('../collectionIntelligence', () => ({
  ...mocks,
  buildMediaGraph(entries: unknown[], _meta: unknown, _prefs: unknown, graphStats: unknown) {
    const collections = mocks.buildAlbumCollections(entries, undefined, _prefs as Record<string, string>);
    return {
      collections,
      albums: mocks.buildCanonicalAlbums(collections),
      artists: mocks.buildCanonicalArtists(entries),
      stats: mocks.computeCollectionStats(entries, collections, graphStats),
    };
  },
  loadPreferredEditionPrefs: () => mocks.state.prefs,
  resolvePreferredEdition: vi.fn(),
  savePreferredEditionPref: vi.fn(),
}));
vi.mock('../tier34/client', () => ({
  tier34MediaGraphStats: () => Promise.resolve(mocks.state.response),
}));

describe('collection intelligence library projections', () => {
  afterEach(() => { vi.clearAllMocks(); });

  it('reuses collection and artist projections on graph-stats refresh', async () => {
    const container = document.createElement('div');
    const root = createRoot(container);
    const entries = [{ id: 'fixture' }] as LockerEntry[];
    let result!: UseCollectionIntelligenceResult;
    function Probe() {
      result = useCollectionIntelligence(entries);
      return null;
    }
    try {
      await act(async () => root.render(createElement(Probe)));
      expect(mocks.buildAlbumCollections).toHaveBeenCalledTimes(2);
      expect(mocks.buildCanonicalArtists).toHaveBeenCalledTimes(1);
      const collections = result.collections;
      const artists = result.graph.artists;
      const albums = result.graph.albums;
      expect(result.graph.collections).toBe(collections);

      mocks.state.response = { hashes: 9 };
      await act(async () => result.refreshGraphStats());
      expect(mocks.buildAlbumCollections).toHaveBeenCalledTimes(2);
      expect(mocks.buildCanonicalArtists).toHaveBeenCalledTimes(1);
      expect(result.collections).toBe(collections);
      expect(result.graph.albums).toBe(albums);
      expect(result.graph.artists).toBe(artists);
      expect(result.graphStats).toEqual({ hashes: 9 });

      mocks.state.prefs = { 'fixture-album': 'chosen-edition' };
      await act(async () => window.dispatchEvent(new Event('sandbox-collection-prefs-change')));
      expect(mocks.buildAlbumCollections).toHaveBeenCalledTimes(4);
      expect(mocks.buildCanonicalArtists).toHaveBeenCalledTimes(2);
      expect(result.graph.collections).toBe(result.collections);
      expect(result.graph.artists).not.toBe(artists);
    } finally {
      await act(async () => root.unmount());
    }
  });
});
