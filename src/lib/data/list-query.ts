/**
 * Server-side search, sort and pagination for list screens.
 *
 * Lists are filtered, sorted and sliced on the server; the browser receives
 * one page of rows plus counts. Sorting matches the client table: nulls last
 * in both directions, ties broken by id so pages never repeat or skip rows.
 *
 * Pure module (relative imports only) so the Node test runner can load it.
 */

export type SortValue = string | number | null;

export interface ListParams {
  q: string;
  page: number;
  sort: string | null;
  dir: "asc" | "desc";
}

export interface ListPage<T> {
  rows: T[];
  /** Rows after filtering and search, before slicing. */
  total: number;
  page: number;
  pageCount: number;
  pageSize: number;
  sort: { key: string; direction: "asc" | "desc" };
  q: string;
}

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? null;

/** Reads q, page, sort and dir from URL search params (bounded and validated). */
export function parseListParams(params: Params): ListParams {
  const q = (one(params.q) ?? "").slice(0, 100);
  const page = Math.max(1, Math.min(10_000, Number.parseInt(one(params.page) ?? "1", 10) || 1));
  const sortRaw = one(params.sort);
  const sort = sortRaw && /^[a-z0-9_]{1,20}$/i.test(sortRaw) ? sortRaw : null;
  const dir = one(params.dir) === "asc" ? "asc" : "desc";
  return { q, page, sort, dir };
}

/** Case-insensitive substring match over any of the values. */
export function matchesSearch(q: string, values: Array<string | null | undefined>): boolean {
  const s = q.trim().toLowerCase();
  return !s || values.some((v) => (v ?? "").toLowerCase().includes(s));
}

export function compareSortValues(a: SortValue, b: SortValue, direction: "asc" | "desc"): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return (a < b ? -1 : 1) * (direction === "asc" ? 1 : -1);
}

/**
 * Applies search, sort and pagination. Unknown sort keys fall back to the
 * default; a page past the end returns the last page.
 */
export function paginate<T extends { id: string }>(
  rows: T[],
  params: ListParams,
  options: {
    search: (row: T) => Array<string | null | undefined>;
    sorts: Record<string, (row: T) => SortValue>;
    defaultSort: { key: string; direction: "asc" | "desc" };
    pageSize?: number;
  },
): ListPage<T> {
  const pageSize = options.pageSize ?? 50;
  const sort = params.sort && options.sorts[params.sort] ? { key: params.sort, direction: params.dir } : options.defaultSort;
  const get = options.sorts[sort.key]!;
  const filtered = params.q ? rows.filter((r) => matchesSearch(params.q, options.search(r))) : rows;
  const sorted = [...filtered].sort((a, b) => compareSortValues(get(a), get(b), sort.direction) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const pageCount = Math.max(1, Math.ceil(sorted.length / pageSize));
  const page = Math.min(params.page, pageCount);
  return {
    rows: sorted.slice((page - 1) * pageSize, page * pageSize),
    total: sorted.length,
    page,
    pageCount,
    pageSize,
    sort,
    q: params.q,
  };
}
