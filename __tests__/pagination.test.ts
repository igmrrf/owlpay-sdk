import { describe, test, expect, mock, afterEach } from 'bun:test';
import { OwlPayClient } from '../src/client.ts';
import { CustomersService } from '../src/services/customers.service.ts';
import { collectAll, paginate, toQueryParams } from '../src/pagination.ts';
import type { Paginated } from '../src/types.ts';

const originalFetch = globalThis.fetch;

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('toQueryParams()', () => {
  test('returns undefined for no params or only undefined/null values', () => {
    expect(toQueryParams(undefined)).toBeUndefined();
    expect(toQueryParams({})).toBeUndefined();
    expect(toQueryParams({ a: undefined, b: null })).toBeUndefined();
  });

  test('stringifies numbers and booleans and drops undefined/null', () => {
    expect(toQueryParams({ page: 2, live: false, q: 'x', skip: undefined, none: null })).toEqual({
      page: '2',
      live: 'false',
      q: 'x',
    });
  });
});

describe('paginate()', () => {
  function makePage<T>(data: T[], current: number, next: string | null): Paginated<T> {
    return { data, links: { first: null, prev: null, next }, meta: { current_page: current, from: null, to: null, per_page: 0 } };
  }

  test('passes filters and page numbers to fetchPage without mutating params', async () => {
    const calls: unknown[] = [];
    const params = { kind: 'x' };
    const fetchPage = async (p: { kind: string; page: number }) => {
      calls.push(p);
      return makePage([p.page * 10], p.page, p.page < 3 ? 'next' : null);
    };

    expect(await collectAll(paginate(fetchPage, params))).toEqual([10, 20, 30]);
    expect(calls).toEqual([
      { kind: 'x', page: 1 },
      { kind: 'x', page: 2 },
      { kind: 'x', page: 3 },
    ]);
    expect(params).toEqual({ kind: 'x' });
  });

  test('stops when data is not an array', async () => {
    const fetchPage = async () => ({ data: null, links: { next: 'n' }, meta: { current_page: 1 } }) as never;

    expect(await collectAll(paginate(fetchPage))).toEqual([]);
  });
});

describe('customers pagination over the real client (mocked fetch)', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('list() builds the query string and omits undefined params', async () => {
    const urls: string[] = [];
    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
      urls.push(input.toString());
      return jsonResponse({ data: [], links: { first: null, last: null, prev: null, next: null }, meta: { current_page: 1 } });
    }) as unknown as typeof fetch;

    const customers = new CustomersService(new OwlPayClient('k', 'sandbox'));
    await customers.list({ type: 'individual', email: 'a+b@x.io', status: undefined, page: 2 });
    await customers.list();

    expect(urls[0]).toBe('https://harbor-sandbox.owlpay.com/api/v1/customers?type=individual&email=a%2Bb%40x.io&page=2');
    expect(urls[1]).toBe('https://harbor-sandbox.owlpay.com/api/v1/customers');
  });

  test('listAll() walks three pages', async () => {
    const urls: string[] = [];
    globalThis.fetch = mock(async (input: RequestInfo | URL) => {
      const url = new URL(input.toString());
      urls.push(url.search);
      const n = Number(url.searchParams.get('page'));
      return jsonResponse({
        data: [{ uuid: `c${n}` }],
        links: { first: null, last: null, prev: null, next: n < 3 ? `?page=${n + 1}` : null },
        meta: { current_page: n, last_page: 3, per_page: 1, from: n, to: n, total: 3 },
      });
    }) as unknown as typeof fetch;

    const customers = new CustomersService(new OwlPayClient('k', 'sandbox'));
    const all = await customers.listAll({ type: 'business' });

    expect(all.map((c) => c.uuid)).toEqual(['c1', 'c2', 'c3']);
    expect(urls).toEqual(['?type=business&page=1', '?type=business&page=2', '?type=business&page=3']);
  });

  test('iterate() throws the API error (4xx is not swallowed)', async () => {
    globalThis.fetch = mock(async () =>
      jsonResponse({ message: 'The API key is invalid or revoked.', code: 1002 }, 401),
    ) as unknown as typeof fetch;

    const customers = new CustomersService(new OwlPayClient('k', 'sandbox'));
    let caught: unknown;
    try {
      for await (const _ of customers.iterate()) {
        // unreachable
      }
    } catch (e) {
      caught = e;
    }
    expect((caught as Error).message).toBe('The API key is invalid or revoked.');
    expect((caught as { status: number }).status).toBe(401);
  });

  test('delete() sends DELETE to the encoded uuid', async () => {
    let method = '';
    let url = '';
    globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      url = input.toString();
      method = init?.method ?? '';
      return jsonResponse({ message: 'The customer was deleted successfully.', data: null });
    }) as unknown as typeof fetch;

    const customers = new CustomersService(new OwlPayClient('k', 'sandbox'));
    const res = await customers.delete('cus 1');

    expect(method).toBe('DELETE');
    expect(url).toBe('https://harbor-sandbox.owlpay.com/api/v1/customers/cus%201');
    expect(res).toEqual({ message: 'The customer was deleted successfully.', data: null });
  });

  test('getAgreementLink() POSTs redirect_url with the idempotency key', async () => {
    let init: RequestInit | undefined;
    let url = '';
    globalThis.fetch = mock(async (input: RequestInfo | URL, i?: RequestInit) => {
      url = input.toString();
      init = i;
      return jsonResponse({ data: { agreement_link: 'https://x/agreements?uuid=agt_1' } });
    }) as unknown as typeof fetch;

    const customers = new CustomersService(new OwlPayClient('k', 'sandbox'));
    const res = await customers.getAgreementLink('cus_1', { redirect_url: 'https://example.com' }, 'idem-9');

    expect(url).toBe('https://harbor-sandbox.owlpay.com/api/v1/customers/cus_1/agreement_link');
    expect(init?.method).toBe('POST');
    expect(init?.body).toBe(JSON.stringify({ redirect_url: 'https://example.com' }));
    expect(new Headers(init?.headers as HeadersInit).get('X-Idempotency-Key')).toBe('idem-9');
    expect(res.data.agreement_link).toBe('https://x/agreements?uuid=agt_1');
  });
});

describe('paginate() edge cases', () => {
  test('tolerates numeric-string meta values and a numeric-string start page', async () => {
    const seen: number[] = [];
    const fetchPage = async (p: { page: number }) => {
      seen.push(p.page);
      return {
        data: [p.page],
        links: { first: null, prev: null, next: 'n' },
        meta: { current_page: String(p.page), last_page: '3', per_page: 1, from: 1, to: 1 },
      } as never as Paginated<number>;
    };

    expect(await collectAll(paginate(fetchPage, { page: '2' as unknown as number }))).toEqual([2, 3]);
    expect(seen).toEqual([2, 3]);
  });

  test('falls back to page 1 for an invalid start page', async () => {
    const seen: number[] = [];
    const fetchPage = async (p: { page: number }) => {
      seen.push(p.page);
      return { data: [1], links: { first: null, prev: null, next: null }, meta: { current_page: 1, per_page: 1, from: 1, to: 1 } };
    };

    await collectAll(paginate(fetchPage, { page: 0 }));
    expect(seen).toEqual([1]);
  });
});
