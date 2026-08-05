/**
 * Table state lives in the URL, not in React.
 *
 * Sorting, paging and filtering are all encoded as search parameters, which
 * buys several things at once: the pages stay server components, pagination is
 * genuinely server-side rather than slicing an array the browser already
 * downloaded, a filtered view can be linked to and bookmarked, and the back
 * button behaves the way people expect.
 *
 * The alternative — client state — would force `"use client"` onto every list
 * page in the application and pull the whole dataset into the browser to sort
 * it. This system has tables that must never do that.
 *
 * Parsing is deliberately forgiving. Search parameters are user input and
 * arrive hand-edited, stale or malformed; every field falls back to a sane
 * default rather than throwing a page away.
 */

export const DEFAULT_PAGE_SIZE = 25;
export const MAX_PAGE_SIZE = 100;

export type SortDirection = "asc" | "desc";

export type TableParams = {
  page: number;
  pageSize: number;
  query: string;
  sort: string | null;
  direction: SortDirection;
};

export type RawSearchParams = Record<string, string | string[] | undefined>;

const first = (v: string | string[] | undefined): string | undefined =>
  Array.isArray(v) ? v[0] : v;

/**
 * @param sortable Columns that may be sorted. An unlisted key is dropped
 *   rather than trusted — the value reaches a database `order by`, so it is
 *   validated against a whitelist here and never passed through.
 */
/**
 * Namespaces the parameter names, so two tables can share one route.
 *
 * Without this, a page with an approvals table and a history table has both
 * reading `?page` — sorting one reorders the other and paging one resets the
 * other. `prefix: "hist"` gives `hist_page`, `hist_sort` and so on.
 *
 * An empty prefix keeps the bare names, so single-table pages are unaffected.
 */
export const paramName = (prefix: string | undefined, key: string): string =>
  prefix ? `${prefix}_${key}` : key;

export function parseTableParams(
  searchParams: RawSearchParams | undefined,
  options: {
    sortable?: readonly string[];
    defaultSort?: string;
    pageSize?: number;
    prefix?: string;
  } = {},
): TableParams {
  const sp = searchParams ?? {};
  const {
    sortable = [],
    defaultSort = null,
    pageSize: fallbackSize,
    prefix,
  } = options;
  const k = (key: string) => first(sp[paramName(prefix, key)]);

  const pageRaw = Number.parseInt(k("page") ?? "", 10);
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;

  const sizeRaw = Number.parseInt(k("size") ?? "", 10);
  const pageSize =
    Number.isFinite(sizeRaw) && sizeRaw > 0
      ? Math.min(sizeRaw, MAX_PAGE_SIZE)
      : (fallbackSize ?? DEFAULT_PAGE_SIZE);

  const requested = k("sort")?.trim() || null;
  const sort =
    requested && sortable.includes(requested) ? requested : defaultSort;

  const direction: SortDirection = k("dir") === "desc" ? "desc" : "asc";

  return {
    page,
    pageSize,
    query: (k("q") ?? "").trim().slice(0, 200),
    sort,
    direction,
  };
}

/** Inclusive `[from, to]` for a PostgREST `.range()`. */
export function rangeFor({ page, pageSize }: TableParams): [number, number] {
  const from = (page - 1) * pageSize;
  return [from, from + pageSize - 1];
}

export type PageInfo = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  from: number;
  to: number;
  hasPrevious: boolean;
  hasNext: boolean;
};

/** Human-facing paging figures. `from`/`to` are 1-based for display. */
export function pageInfo(params: TableParams, total: number): PageInfo {
  const totalPages = Math.max(1, Math.ceil(total / params.pageSize));
  const page = Math.min(params.page, totalPages);
  const from = total === 0 ? 0 : (page - 1) * params.pageSize + 1;
  const to = Math.min(page * params.pageSize, total);
  return {
    page,
    pageSize: params.pageSize,
    total,
    totalPages,
    from,
    to,
    hasPrevious: page > 1,
    hasNext: page < totalPages,
  };
}

/**
 * A URL with some parameters changed and the rest preserved.
 *
 * Changing a filter resets to page one — staying on page 7 of a result set
 * that now has two pages shows an empty table and looks broken. Paging itself
 * is the exception.
 */
export function buildTableHref(
  pathname: string,
  current: RawSearchParams | undefined,
  changes: Partial<Record<"page" | "size" | "q" | "sort" | "dir", string | number | null>>,
  prefix?: string,
): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(current ?? {})) {
    const value = first(v);
    if (value !== undefined && value !== "") sp.set(k, value);
  }
  for (const [k, v] of Object.entries(changes)) {
    const name = paramName(prefix, k);
    if (v === null || v === "") sp.delete(name);
    else sp.set(name, String(v));
  }
  // Only this table's page resets. A sibling table on the same route keeps
  // its position — filtering one should not silently rewind the other.
  if (!("page" in changes)) sp.delete(paramName(prefix, "page"));

  const qs = sp.toString();
  return qs ? `${pathname}?${qs}` : pathname;
}

/** Clicking the sorted column flips direction; a new column starts ascending. */
export function nextSortFor(
  column: string,
  params: TableParams,
): { sort: string; dir: SortDirection } {
  if (params.sort !== column) return { sort: column, dir: "asc" };
  return { sort: column, dir: params.direction === "asc" ? "desc" : "asc" };
}
