// Shared helpers for page-numbered list endpoints (`?page=N`).

import type { Paginated } from "./types.ts";

/** Values accepted in list query params. `undefined` and `null` are dropped. */
export type QueryValue = string | number | boolean | null | undefined;

/**
 * Convert a params object into string query params for `OwlPayClient.get`.
 * Drops `undefined` and `null` values. Returns `undefined` when nothing is left.
 */
export function toQueryParams(
  params: object | undefined,
): Record<string, string> | undefined {
  if (!params) return undefined;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(params) as [string, QueryValue][]) {
    if (value === undefined || value === null) continue;
    out[key] = String(value);
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Walk a page-numbered list endpoint and yield every item.
 *
 * Starts at `params.page` (default 1) and requests the next page number until one of:
 * - `links.next` is `null` (or missing),
 * - `meta.current_page >= meta.last_page` (when `last_page` is present),
 * - a page has no items,
 * - `meta.current_page` is missing or is not the page that was requested (malformed response).
 *
 * Never assumes a page size. Does not mutate `params`. Errors from `fetchPage` propagate.
 *
 * @param fetchPage - Fetches one page for the given params (e.g. a service's `list` method).
 * @param params - Filters plus an optional starting `page` (integer >= 1; otherwise 1).
 */
export async function* paginate<T, const P extends object = { page?: number }>(
  fetchPage: (params: P & { page: number }) => Promise<Paginated<T>>,
  params?: P,
): AsyncGenerator<T, void, undefined> {
  // Accept numeric strings too (some list methods type `page` as a string).
  const start = Number((params as { page?: number | string } | undefined)?.page ?? 1);
  let page = Number.isInteger(start) && start >= 1 ? start : 1;
  for (;;) {
    const res = await fetchPage({ ...(params as P), page });
    const items = Array.isArray(res?.data) ? res.data : [];
    yield* items;

    if (items.length === 0) return;
    const next = res.links?.next;
    if (typeof next !== "string" || next === "") return;
    // Number() tolerates numeric strings; a missing or non-numeric current_page stops the walk.
    const current = Number(res.meta?.current_page);
    if (!Number.isFinite(current) || current !== page) return;
    const last = res.meta?.last_page;
    if (last !== undefined && last !== null && current >= Number(last)) return;
    page += 1;
  }
}

/** Collect an async iterable (e.g. from {@link paginate}) into an array. */
export async function collectAll<T>(items: AsyncIterable<T>): Promise<T[]> {
  const out: T[] = [];
  for await (const item of items) out.push(item);
  return out;
}

/** One page of a list endpoint that uses cursors instead of page numbers. */
export interface CursorPage<T> {
  data: T[];
  /** Pass it as `cursor` to get the next page. `null` on the last page. */
  next_cursor: string | null;
}

/**
 * Walk a cursor list endpoint and yield every item.
 *
 * Starts at `params.cursor` (default: the first page) and passes each `next_cursor` on as `cursor`, until
 * `next_cursor` is `null`, missing or empty, or is a cursor that was already requested.
 *
 * An empty page does not stop the walk. Does not mutate `params`. Errors from `fetchPage` propagate.
 *
 * @param fetchPage - Fetches one page for the given params (e.g. a service's `list...` method).
 * @param params - Filters plus an optional starting `cursor`.
 */
export async function* paginateCursor<
  T,
  const P extends object = { cursor?: string | null | undefined },
>(
  fetchPage: (params: P & { cursor?: string | null | undefined }) => Promise<CursorPage<T>>,
  params?: P & { cursor?: string | null | undefined },
): AsyncGenerator<T, void, undefined> {
  const requested = new Set<string>();
  let query = { ...params } as P & { cursor?: string | null | undefined };
  for (;;) {
    if (query.cursor) requested.add(query.cursor);
    const res = await fetchPage(query);
    if (Array.isArray(res?.data)) yield* res.data;

    const next = res?.next_cursor;
    if (typeof next !== "string" || next === "" || requested.has(next)) return;
    query = { ...query, cursor: next };
  }
}
