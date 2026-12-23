import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { createOwlPaySDK } from '../src/index.ts';

const PATH = '/api/v1/notifications/subscriptions';
const originalFetch = globalThis.fetch;
let requests: { method: string; path: string; body: unknown; key: string | null }[];
let reply: (url: URL) => unknown;

beforeEach(() => {
  requests = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    requests.push({
      method: init.method ?? 'GET',
      path: url.pathname + url.search,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
      key: new Headers(init.headers).get('X-Idempotency-Key'),
    });
    return Response.json(reply(url));
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const { webhooks } = createOwlPaySDK('k', 'sandbox', { maxRetries: 0 });

/** "Simple" pagination as Harbor sends it: `links.last` is null, and there is no `last_page` or `total`. */
function simplePage(url: URL, lastPage: number) {
  const page = Number(url.searchParams.get('page') ?? 1);
  return {
    data: [{ uuid: `sub_${page}` }],
    links: { first: `${PATH}?page=1`, last: null, prev: null, next: page < lastPage ? `${PATH}?page=${page + 1}` : null },
    meta: { current_page: page, current_page_url: `${PATH}?page=${page}`, from: page, path: PATH, per_page: 1, to: page },
  };
}

describe('webhooks.update()', () => {
  test('sends PUT with name and enabled', async () => {
    reply = () => ({ data: { uuid: 'sub 1', name: 'Renamed', enabled: false } });
    const { data } = await webhooks.update('sub 1', { name: 'Renamed', enabled: false }, 'my-key');
    expect(requests).toEqual([
      { method: 'PUT', path: `${PATH}/sub%201`, body: { name: 'Renamed', enabled: false }, key: 'my-key' },
    ]);
    expect(data.name).toBe('Renamed');
  });

  test('generates an idempotency key when none is given', async () => {
    reply = () => ({ data: {} });
    await webhooks.update('sub_1', { name: 'x', enabled: true });
    expect(requests[0]!.key).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('webhooks.list(), iterate() and listAll()', () => {
  beforeEach(() => {
    reply = (url) => simplePage(url, 2);
  });

  test('list sends the page only when given', async () => {
    await webhooks.list();
    await webhooks.list({ page: 2 });
    await webhooks.list({ page: undefined });
    expect(requests.map((r) => r.path)).toEqual([PATH, `${PATH}?page=2`, PATH]);
  });

  test('iterate walks both pages, then stops', async () => {
    const uuids: string[] = [];
    for await (const subscription of webhooks.iterate()) uuids.push(subscription.uuid);
    expect(uuids).toEqual(['sub_1', 'sub_2']);
    expect(requests.map((r) => r.path)).toEqual([`${PATH}?page=1`, `${PATH}?page=2`]);
  });

  test('listAll starts at the given page', async () => {
    expect((await webhooks.listAll({ page: 2 })).map((s) => s.uuid)).toEqual(['sub_2']);
    expect(requests.length).toBe(1);
  });
});

test('webhooks.create() works without notification_types and returns the secret', async () => {
  reply = () => ({ data: { id: 236, uuid: 'sub_1', callback_secret: 'whs_x' } });
  const { data } = await webhooks.create({ endpoint: 'https://example.com/hook' });
  expect(requests[0]!.body).toEqual({ endpoint: 'https://example.com/hook' });
  expect(data.callback_secret).toBe('whs_x');
  expect(data.id).toBe(236);
});
