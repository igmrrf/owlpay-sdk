import { afterEach, beforeEach, describe, expect, test } from 'bun:test';
import { OwlPayClient } from '../src/client.ts';
import { createOwlPaySDK } from '../src/index.ts';

const MESSAGE = 'OwlPay request path has an empty, "." or ".." segment. Check that every ID you pass is valid.';
const BASE = 'https://harbor-sandbox.owlpay.com';

const originalFetch = globalThis.fetch;
let sent: string[] = [];

beforeEach(() => {
  sent = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    sent.push(String(input));
    return Response.json({ data: [], links: { next: null }, meta: { current_page: 1 } });
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

/** Stands in for any argument: an ID in a path, and an object with the fields the SDK checks before sending. */
function probe(index: number) {
  return { file: new Blob(['x']), fileName: 'x.pdf', answers: {}, toString: () => `probe-${index}` };
}

type AnyMethod = (...args: unknown[]) => unknown;
const PROBE_COUNT = 5;

/** Every service method of the SDK, found at runtime so that new services are covered too. */
function serviceMethods(): [name: string, call: AnyMethod][] {
  const services = Object.entries(createOwlPaySDK('test-key', 'sandbox', { maxRetries: 0 })) as [string, object][];
  return services.flatMap(([service, instance]) =>
    Object.getOwnPropertyNames(Object.getPrototypeOf(instance))
      .filter((method) => method !== 'constructor')
      .map((method): [string, AnyMethod] => [
        `${service}.${method}`,
        async (...args) => {
          const result = (instance as Record<string, AnyMethod>)[method]!(...args);
          // Iterators send nothing until they are read.
          return result && typeof result === 'object' && Symbol.asyncIterator in result
            ? (result as AsyncGenerator).next()
            : result;
        },
      ]),
  );
}

describe('service methods reject IDs that change the path', () => {
  const covered: string[] = [];

  for (const [name, call] of serviceMethods()) {
    test(name, async () => {
      const args = Array.from({ length: PROBE_COUNT }, (_, i) => probe(i));
      const result = await call(...args);
      // A private helper that builds a path is a method at runtime too. It sends nothing itself.
      if (typeof result === 'string') return;
      // If this fails for a new method, give `probe` the fields that the method needs.
      expect(sent.length).toBeGreaterThan(0);

      const segments = new URL(sent[0]!).pathname.split('/');
      for (const index of args.keys()) {
        if (!segments.includes(`probe-${index}`)) continue;
        covered.push(`${name}#${index}`);
        for (const id of ['', '.', '..']) {
          sent = [];
          await expect(call(...args.map((arg, i) => (i === index ? id : arg)))).rejects.toThrow(MESSAGE);
          expect(sent).toEqual([]);
        }
      }
    });
  }

  test('the methods above include the ones that take IDs', () => {
    expect(covered).toEqual(
      expect.arrayContaining(['customers.delete#0', 'bankAccounts.get#0', 'bankAccounts.get#1', 'webhooks.delete#0']),
    );
  });
});

describe('OwlPayClient paths', () => {
  const client = new OwlPayClient('test-key', 'sandbox', { maxRetries: 0 });

  const rejected = [
    '/',
    '//x',
    '/a//b',
    '/a/',
    '/a/?q=1',
    '/a/#f',
    '/a/.',
    '/a/../b',
    '/a/..?q=1',
    '/a/..#f',
    // Percent-encoded dots
    '/a/%2e',
    '/a/%2E%2e/b',
    '/a/.%2e',
    '/a/%2E.',
    // The URL parser reads "\" as "/"
    '/a/..\\b',
    '/a\\..\\b',
    '/a/\\b',
    // It removes tab, LF and CR anywhere, and other control characters and spaces at the end
    '/a/.\t./b',
    '/a/%2\ne',
    '/a/\r',
    '/a/.. ',
    '/a/..\0',
    '/a/ ',
    '/a/.. \n\x1f',
  ];
  for (const path of rejected) {
    test(`rejects ${JSON.stringify(path)}`, async () => {
      await expect(client.request('DELETE', path)).rejects.toThrow(MESSAGE);
      expect(sent).toEqual([]);
    });
  }

  // Joined straight onto the host, these would send the API key to another origin (or are not a path at all).
  const withoutSlash = [
    '@other.example/x',
    '.other.example/x',
    ':8443/x',
    ':p@other.example/x',
    '\t@other.example/x',
    ' /x',
    '\n/x',
    '\\x',
    'x',
    '..',
    '?q=1',
    '#f',
    '',
  ];
  for (const path of withoutSlash) {
    test(`rejects ${JSON.stringify(path)}, which has no leading slash`, async () => {
      const err = await client.get(path).then(
        () => undefined,
        (e: unknown) => e as Error,
      );
      expect(err).toBeInstanceOf(Error);
      expect(err!.message).toBe('OwlPay request path must start with "/".');
      expect(sent).toEqual([]);
    });
  }

  test('an "@" or ":" after the leading slash stays in the path', async () => {
    await client.get('/@other.example:8443/x');
    expect(new URL(sent[0]!).origin).toBe(BASE);
    expect(new URL(sent[0]!).pathname).toBe('/@other.example:8443/x');
  });

  const accepted = [
    '/x',
    '/api/v1/customers/.../cards',
    '/api/v1/customers/..a',
    '/api/v1/customers/a..',
    '/api/v1/customers/v1.2',
    '/api/v1/customers/%252e%252e',
    '/api/v1/customers/..%2Fa',
    '/api/v1/customers?next=/a//../b/',
    '/api/v1/customers#/../',
  ];
  for (const path of accepted) {
    test(`sends ${JSON.stringify(path)} unchanged`, async () => {
      await client.request('GET', path);
      expect(sent).toEqual([`${BASE}${path}`]);
      expect(new URL(sent[0]!).href).toBe(`${BASE}${path}`);
    });
  }

  test('checks a path with a long run of spaces quickly', async () => {
    const start = performance.now();
    await client.get(`/a${' '.repeat(100_000)}b`);
    expect(performance.now() - start).toBeLessThan(1000);
  });

  test('checks the path before the query params are added', async () => {
    await expect(client.get('/a/..', { page: '1' })).rejects.toThrow(MESSAGE);
    await client.get('/a', { next: '/../' });
    expect(sent).toEqual([`${BASE}/a?next=%2F..%2F`]);
  });

  test('returns a rejected promise with an error that does not quote the path', async () => {
    const promise = client.get('/api/v1/customers/secret-id/cards/..');
    const err = await promise.then(
      () => undefined,
      (e: unknown) => e as Error,
    );
    expect(err).toBeInstanceOf(Error);
    expect(err!.message).toBe(MESSAGE);
    expect(JSON.stringify({ ...err })).not.toContain('secret-id');
  });
});
