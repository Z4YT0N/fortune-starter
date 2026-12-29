/** What a list shows, kept in the address bar: it survives reload, can be shared and can be saved. */
export type ListState = {
  q: string;
  /** Column key, with a minus in front for descending. */
  sort: string;
  page: number;
  size: number;
  /** Filter name to chosen values. */
  filters: Record<string, string[]>;
  /** Hidden columns. */
  hide: string[];
};

export const PAGE_SIZES = [20, 50, 100];
const RESERVED = new Set(['q', 'sort', 'page', 'size', 'hide']);

type Search = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? '';
const split = (value: string) =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 50);

/** Reads the address. Anything unknown is ignored, so an old or edited link never breaks a page. */
export function parseListState(search: Search, allowed: { sortable: string[]; filters: string[]; defaultSort: string }): ListState {
  const sort = first(search.sort);
  const size = Number(first(search.size));
  return {
    q: first(search.q).slice(0, 100),
    sort: allowed.sortable.includes(sort.replace(/^-/, '')) ? sort : allowed.defaultSort,
    page: Math.min(Math.max(1, Math.trunc(Number(first(search.page))) || 1), 100_000),
    size: PAGE_SIZES.includes(size) ? size : PAGE_SIZES[0],
    filters: Object.fromEntries(allowed.filters.map((name) => [name, split(first(search[name]))] as const).filter(([, values]) => values.length)),
    hide: split(first(search.hide))
  };
}

/** The part of the address worth saving as a view: everything except the page. */
export function viewQuery(params: URLSearchParams): string {
  const copy = new URLSearchParams(params);
  copy.delete('page');
  copy.sort();
  return copy.toString();
}

export const isFilterParam = (name: string) => !RESERVED.has(name);
