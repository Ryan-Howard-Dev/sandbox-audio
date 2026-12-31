export const SEARCH_SORT_KEY = 'sandbox_search_sort_order';

export type SearchSortOrder = 'newest' | 'oldest';

export function loadSearchSortOrder(): SearchSortOrder {
  return localStorage.getItem(SEARCH_SORT_KEY) === 'oldest' ? 'oldest' : 'newest';
}

export function saveSearchSortOrder(order: SearchSortOrder): void {
  localStorage.setItem(SEARCH_SORT_KEY, order);
  window.dispatchEvent(new Event('sandbox-settings-change'));
}

export function parseReleaseYear(value?: string): number {
  if (!value) return 0;
  const y = parseInt(value.slice(0, 4), 10);
  return Number.isFinite(y) ? y : 0;
}

export function sortByReleaseYear<T extends { releaseYear?: string; title?: string }>(
  items: T[],
  order?: SearchSortOrder,
): T[] {
  const dir = order ?? loadSearchSortOrder();
  // Parse each catalogue release year once, rather than per comparison.
  // A per-sort collator preserves the current default locale and numeric
  // title ordering without rebuilding the options for every year tie.
  if (items.length < 2) return [...items];
  const dated = items.map((item) => ({
    item,
    year: parseReleaseYear(item.releaseYear),
    title: item.title ?? '',
  }));
  let collator: Intl.Collator | undefined;
  return dated.sort((a, b) => {
    if (a.year !== b.year) {
      return dir === 'oldest' ? a.year - b.year : b.year - a.year;
    }
    collator ??= new Intl.Collator(undefined, { numeric: true });
    return collator.compare(a.title, b.title);
  }).map(({ item }) => item);
}
