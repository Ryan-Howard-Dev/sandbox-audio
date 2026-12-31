/**
 * Maps shell station state to the highlighted mobile bottom-nav tab.
 */

export type DiscoverTabId = 'feed' | 'explore' | 'playlists';

export type MobileTabActiveId =
  | 'home'
  | 'locker'
  | 'discover'
  | 'podcasts'
  | 'audiobooks'
  | 'sonic-locker'
  | 'insights'
  | 'settings'
  | 'dj'
  | 'library'
  | 'mobile-search'
  | 'mobile-menu';

/** Enabled format-pillar destinations must remain accessible when a primary pin is reassigned. */
export function mobilePillarOverflowIds(
  pinnedTabIds: ReadonlySet<string>,
  podcastsEnabled: boolean,
  audiobooksEnabled: boolean,
): Array<'locker' | 'podcasts' | 'audiobooks'> {
  const ids: Array<'locker' | 'podcasts' | 'audiobooks'> = [];
  if (!pinnedTabIds.has('locker')) ids.push('locker');
  if (podcastsEnabled && !pinnedTabIds.has('podcasts')) ids.push('podcasts');
  if (audiobooksEnabled && !pinnedTabIds.has('audiobooks')) ids.push('audiobooks');
  return ids;
}

const MOBILE_MENU_STATIONS = new Set([
  'sonic-locker',
  'audiobooks',
  'insights',
  'settings',
]);

export type ResolveMobileTabActiveIdInput = {
  station: string;
  discoverTab?: DiscoverTabId;
  mobileSearchOpen: boolean;
  pinnedTabIds: ReadonlySet<string>;
  navPinTabs: readonly string[];
};

export function resolveMobileTabActiveId(input: ResolveMobileTabActiveIdInput): MobileTabActiveId {
  const { station, discoverTab, mobileSearchOpen, pinnedTabIds, navPinTabs } = input;

  if (mobileSearchOpen || station === 'search') {
    return pinnedTabIds.has('mobile-search') ? 'mobile-search' : 'mobile-menu';
  }

  if (station === 'discover') {
    if (discoverTab === 'playlists') return 'mobile-menu';
    if (pinnedTabIds.has('discover')) return 'discover';
    return 'mobile-menu';
  }

  if (station === 'locker' || station === 'podcasts' || station === 'audiobooks') {
    return pinnedTabIds.has(station) ? station : 'mobile-menu';
  }

  if (MOBILE_MENU_STATIONS.has(station)) return 'mobile-menu';
  if (pinnedTabIds.has(station)) return station as MobileTabActiveId;
  return navPinTabs[0] === 'search' ? 'mobile-search' : (navPinTabs[0] as MobileTabActiveId);
}
