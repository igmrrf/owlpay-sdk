import { describe, test, expect } from 'bun:test';
import { collectAll, paginateCursor } from '../src/index.ts';
import type { CursorPage } from '../src/index.ts';

interface Params {
  cursor?: string | null | undefined;
  limit?: number | undefined;
}

/** Answer page N with `pages[N]` and record the params. Throws when more pages are requested than expected. */
function source(...pages: unknown[]) {
  const calls: Params[] = [];
  const fetchPage = async (params: Params) => {
    calls.push(params);
    if (calls.length > pages.length) throw new Error(`unexpected request ${calls.length}`);
    return pages[calls.length - 1] as CursorPage<number>;
  };
  return { calls, fetchPage };
}

describe('paginateCursor()', () => {
  test('passes next_cursor on as cursor, keeps the other params and does not mutate them', async () => {
    const { calls, fetchPage } = source(
      { data: [1, 2], next_cursor: 'a' },
      { data: [3], next_cursor: 'b' },
      { data: [4], next_cursor: null },
    );
    const params = Object.freeze({ limit: 2 });

    expect(await collectAll(paginateCursor(fetchPage, params))).toEqual([1, 2, 3, 4]);
    expect(calls).toEqual([{ limit: 2 }, { limit: 2, cursor: 'a' }, { limit: 2, cursor: 'b' }]);
    expect(calls[0]).not.toHaveProperty('cursor');
    expect(params).toEqual({ limit: 2 });
  });

  test('starts at the given cursor', async () => {
    const { calls, fetchPage } = source({ data: [3], next_cursor: null });
    expect(await collectAll(paginateCursor(fetchPage, { cursor: 'a' }))).toEqual([3]);
    expect(calls).toEqual([{ cursor: 'a' }]);
  });

  test.each([
    ['null', { data: [1], next_cursor: null }],
    ['missing', { data: [1] }],
    ['empty', { data: [1], next_cursor: '' }],
  ])('stops when next_cursor is %s', async (_name, page) => {
    const { calls, fetchPage } = source(page);
    expect(await collectAll(paginateCursor(fetchPage))).toEqual([1]);
    expect(calls).toHaveLength(1);
  });

  test('stops when the server repeats the cursor of the page it just sent', async () => {
    const { calls, fetchPage } = source({ data: [1], next_cursor: 'a' }, { data: [2], next_cursor: 'a' });
    expect(await collectAll(paginateCursor(fetchPage))).toEqual([1, 2]);
    expect(calls).toHaveLength(2);
  });

  test('stops when the server goes back to an earlier cursor, also the starting one', async () => {
    const { calls, fetchPage } = source({ data: [1], next_cursor: 'b' }, { data: [2], next_cursor: 'a' });
    expect(await collectAll(paginateCursor(fetchPage, { cursor: 'a' }))).toEqual([1, 2]);
    expect(calls).toHaveLength(2);
  });

  test('an empty page does not end the walk', async () => {
    const { fetchPage } = source({ data: [], next_cursor: 'a' }, { data: [1], next_cursor: null });
    expect(await collectAll(paginateCursor(fetchPage))).toEqual([1]);
  });

  test('a page without a data array yields nothing', async () => {
    const { fetchPage } = source({ data: null, next_cursor: null });
    expect(await collectAll(paginateCursor(fetchPage))).toEqual([]);
  });

  test('fetches the next page only when it is needed', async () => {
    const { calls, fetchPage } = source({ data: [1, 2], next_cursor: 'a' });
    for await (const item of paginateCursor(fetchPage)) if (item === 2) break;
    expect(calls).toHaveLength(1);
  });

  test('errors propagate', async () => {
    const { fetchPage } = source({ data: [1], next_cursor: 'a' });
    await expect(collectAll(paginateCursor(fetchPage))).rejects.toThrow('unexpected request 2');
  });
});
