import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import {
  createOwlPaySDK,
  OwlPayAPIError,
  OwlPayClient,
  OwlPayError,
  OwlPayNetworkError,
  OwlPayRateLimitError,
  OwlPayTimeoutError,
} from '../src/index.ts';

const API_KEY = 'secret-test-key';
const TIMEOUT_MS = 25;
const originalFetch = globalThis.fetch;
const originalSetTimeout = globalThis.setTimeout;
const originalClearTimeout = globalThis.clearTimeout;

/** Retry delays the client asked for. They run immediately; request timeouts keep their real delay. */
let delays: number[];
/** Request timeout timers that have not been cleared. */
let openTimeouts: Set<unknown>;
let requests: { url: string; init: RequestInit }[];

beforeEach(() => {
  delays = [];
  openTimeouts = new Set();
  requests = [];
  globalThis.setTimeout = ((fn: () => void, ms: number) => {
    if (ms === TIMEOUT_MS) {
      const timer = originalSetTimeout(fn, ms);
      openTimeouts.add(timer);
      return timer;
    }
    delays.push(ms);
    return originalSetTimeout(fn, 0);
  }) as unknown as typeof setTimeout;
  globalThis.clearTimeout = ((timer: ReturnType<typeof setTimeout>) => {
    openTimeouts.delete(timer);
    originalClearTimeout(timer);
  }) as typeof clearTimeout;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  globalThis.setTimeout = originalSetTimeout;
  globalThis.clearTimeout = originalClearTimeout;
});

type Reply = (init: RequestInit) => Response | Promise<Response>;

/** Fake fetch: replies in order, repeating the last one. */
function serve(...replies: Reply[]): void {
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    // Copy the headers: attempts may share one object, and a later change must not rewrite earlier records.
    requests.push({ url: String(input), init: { ...init, headers: new Headers(init.headers) } });
    return replies[Math.min(requests.length, replies.length) - 1]!(init);
  }) as unknown as typeof fetch;
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Reply {
  return () =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}

function html(status: number, headers: Record<string, string> = {}): Reply {
  return () => new Response('<h1>Blocked</h1>', { status, headers: { 'Content-Type': 'text/html', ...headers } });
}

const ok = json(200, { data: 'ok' });

/** Never answers; rejects when aborted, like the real fetch. */
const stalledHeaders: Reply = (init) =>
  new Promise((_, reject) => {
    init.signal!.addEventListener('abort', () => reject(init.signal!.reason));
  });

function brokenBody(status: number, fail: (init: RequestInit, error: (e: unknown) => void) => void): Reply {
  return (init) =>
    new Response(
      new ReadableStream({
        start(c) {
          c.enqueue(new TextEncoder().encode('{"da'));
          fail(init, (e) => c.error(e));
        },
      }),
      { status, headers: { 'Content-Type': 'application/json' } },
    );
}

const stalledBody = brokenBody(200, (init, error) => {
  init.signal!.addEventListener('abort', () => error(init.signal!.reason));
});

function makeClient(options: { maxRetries?: number } = {}): OwlPayClient {
  return new OwlPayClient(API_KEY, 'sandbox', { timeoutMs: TIMEOUT_MS, ...options });
}

async function failure<E = OwlPayAPIError>(promise: Promise<unknown>): Promise<E> {
  try {
    await promise;
  } catch (err) {
    return err as E;
  }
  throw new Error('expected the request to fail');
}

function sentKeys(): (string | null)[] {
  return requests.map(({ init }) => new Headers(init.headers).get('X-Idempotency-Key'));
}

describe('error class and attempts per failure', () => {
  const reset = new TypeError('connection reset');
  const cases: [string, Reply, new (...args: never[]) => OwlPayError, number | undefined, number][] = [
    ['422 JSON', json(422, { message: 'm' }), OwlPayAPIError, 422, 1],
    ['404 JSON', json(404, { message: 'm' }), OwlPayAPIError, 404, 1],
    ['403 JSON', json(403, { message: 'm', code: 1006 }), OwlPayAPIError, 403, 1],
    ['403 problem+json', json(403, {}, { 'Content-Type': 'application/problem+json' }), OwlPayAPIError, 403, 1],
    ['404 HTML', html(404), OwlPayAPIError, 404, 1],
    ['403 HTML', html(403), OwlPayRateLimitError, 403, 4],
    ['429 JSON', json(429, { message: 'm' }), OwlPayRateLimitError, 429, 4],
    ['429 HTML', html(429), OwlPayRateLimitError, 429, 4],
    ['500 JSON', json(500, { message: 'm' }), OwlPayAPIError, 500, 4],
    ['502 HTML', html(502), OwlPayAPIError, 502, 4],
    ['stalled headers', stalledHeaders, OwlPayTimeoutError, undefined, 4],
    ['stalled body', stalledBody, OwlPayTimeoutError, undefined, 4],
    ['fetch rejection', () => Promise.reject(reset), OwlPayNetworkError, undefined, 4],
    ['broken body', brokenBody(200, (_, error) => error(reset)), OwlPayNetworkError, undefined, 4],
  ];

  for (const [name, reply, ErrorClass, status, attempts] of cases) {
    test(`${name}: ${ErrorClass.name} after ${attempts} attempt(s)`, async () => {
      serve(reply);
      const err = await failure<OwlPayError>(makeClient().get('/x'));

      expect(err.constructor).toBe(ErrorClass);
      expect(err.name).toBe(ErrorClass.name);
      expect(err).toBeInstanceOf(OwlPayError);
      expect(err).toBeInstanceOf(Error);
      expect(err.status).toBe(status);
      expect(requests).toHaveLength(attempts);
      expect(delays).toHaveLength(attempts - 1);
      expect(openTimeouts.size).toBe(0);
    });

    test(`${name}: maxRetries 0 makes one attempt`, async () => {
      serve(reply);
      const err = await failure<OwlPayError>(makeClient({ maxRetries: 0 }).get('/x'));
      expect(err.constructor).toBe(ErrorClass);
      expect(requests).toHaveLength(1);
      expect(delays).toEqual([]);
    });
  }

  test('a rate-limit error is also an API error', async () => {
    serve(html(403));
    expect(await failure(makeClient().get('/x'))).toBeInstanceOf(OwlPayAPIError);
  });

  test('a network error keeps the original error as cause', async () => {
    serve(() => Promise.reject(reset));
    const err = await failure<OwlPayNetworkError>(makeClient().get('/x'));
    expect(err.cause).toBe(reset);
    expect(err.message).toContain('connection reset');
  });

  test('throws the error of the last attempt', async () => {
    serve(html(403), stalledHeaders, json(500, {}), json(422, { message: 'final' }));
    const err = await failure(makeClient().get('/x'));
    expect(err.constructor).toBe(OwlPayAPIError);
    expect(err.message).toBe('final');
    expect(requests).toHaveLength(4);
  });
});

describe('error fields', () => {
  test('are read from the response envelope', async () => {
    const envelope = {
      message: 'The required properties (beneficiary_dob) are missing',
      error: 'The required properties (beneficiary_dob) are missing',
      code: 2005,
      error_type: 'general.validation_error',
      errors: { '/destination/beneficiary_info': ['The required properties (beneficiary_dob) are missing'] },
    };
    serve(json(422, envelope, { 'X-Request-Id': 'req_1' }));
    const err = await failure(makeClient().post('/x', {}));

    expect(err.message).toBe(envelope.message);
    expect(err.code).toBe(2005);
    expect(err.errorType).toBe('general.validation_error');
    expect(err.errors).toEqual(envelope.errors);
    expect(err.headers.get('X-Request-Id')).toBe('req_1');
    expect(err.body).toEqual(envelope);
  });

  test('body is raw text when the response is not JSON', async () => {
    serve(html(403));
    const err = await failure(makeClient({ maxRetries: 0 }).get('/x'));
    expect(err.body).toBe('<h1>Blocked</h1>');
    expect(err.code).toBeUndefined();
    expect(err.errors).toBeUndefined();
    expect(err.message).toBe('OwlPay rate limit exceeded');
  });

  test('plain text that happens to parse as JSON stays text', async () => {
    serve(() => new Response('123', { status: 400, headers: { 'Content-Type': 'text/plain' } }));
    expect((await failure(makeClient().get('/x'))).body).toBe('123');
  });

  test('malformed JSON and unexpected field types do not break the error', async () => {
    serve(() => new Response('{"oops', { status: 400, headers: { 'Content-Type': 'application/json' } }));
    expect((await failure(makeClient().get('/x'))).body).toBe('{"oops');

    serve(json(400, { message: null, code: 'X', error_type: 1, errors: ['bad'] }));
    const err = await failure(makeClient().get('/x'));
    expect(err.message).not.toBe('');
    expect(err.code).toBeUndefined();
    expect(err.errorType).toBeUndefined();
    expect(err.errors).toBeUndefined();
    expect(err.body).toEqual({ message: null, code: 'X', error_type: 1, errors: ['bad'] });
  });

  test('a 2xx that is not JSON throws OwlPayError once, without a retry', async () => {
    serve(() => new Response('<html>', { status: 200 }));
    const err = await failure<OwlPayError>(makeClient().post('/x', {}));
    expect(err.constructor).toBe(OwlPayError);
    expect(err.status).toBe(200);
    expect(err.body).toBe('<html>');
    expect(requests).toHaveLength(1);
  });
});

describe('retries', () => {
  const methods: [string, (c: OwlPayClient) => Promise<unknown>][] = [
    ['GET', (c) => c.get('/x')],
    ['POST', (c) => c.post('/x', { a: 1 })],
    ['PATCH', (c) => c.patch('/x', { a: 1 })],
    ['PUT', (c) => c.put('/x', { a: 1 })],
    ['DELETE', (c) => c.delete('/x')],
  ];
  for (const [method, call] of methods) {
    test(`${method} recovers, sending the same key and body each time`, async () => {
      serve(html(403), json(500, {}), () => Promise.reject(new TypeError('reset')), ok);
      expect(await call(makeClient())).toEqual({ data: 'ok' });

      expect(requests).toHaveLength(4);
      const mutating = method !== 'GET' && method !== 'DELETE';
      expect(new Set(sentKeys()).size).toBe(1);
      expect(typeof sentKeys()[0]).toBe(mutating ? 'string' : 'object');
      for (const { init } of requests) {
        expect(init.method).toBe(method);
        expect(init.body).toBe(mutating ? '{"a":1}' : null);
      }
    });
  }

  test('a stalled body is retried', async () => {
    serve(stalledBody, ok);
    expect(await makeClient().get<unknown>('/x')).toEqual({ data: 'ok' });
    expect(requests).toHaveLength(2);
  });

  test('a caller-supplied key is kept; separate calls get separate keys', async () => {
    serve(json(500, {}), ok);
    await makeClient().post('/x', {}, { idempotencyKey: 'mine' });
    expect(sentKeys()).toEqual(['mine', 'mine']);

    await makeClient().post('/x', {});
    await makeClient().post('/x', {});
    expect(sentKeys()[2]).not.toBe(sentKeys()[3]!);
  });

  test('maxRetries sets the number of retries', async () => {
    serve(json(500, {}));
    await failure(makeClient({ maxRetries: 1 }).get('/x'));
    expect(requests).toHaveLength(2);
  });

  test('backoff doubles from 1s, with jitter, up to a limit', async () => {
    const random = Math.random;
    try {
      for (const [value, factor] of [[0, 0.75], [0.5, 1]] as const) {
        delays = [];
        Math.random = () => value;
        serve(json(500, {}));
        await failure(makeClient({ maxRetries: 7 }).get('/x'));
        expect(delays).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000].map((ms) => ms * factor));
      }
    } finally {
      Math.random = random;
    }
  });

  test('Retry-After in seconds is used exactly, for every retryable response', async () => {
    const header = { 'Retry-After': '7' };
    serve(json(429, {}, header), html(403, header), json(503, {}, header), ok);
    await makeClient().get('/x');
    expect(delays).toEqual([7000, 7000, 7000]);
  });

  test('Retry-After accepts an HTTP date', async () => {
    serve(json(429, {}, { 'Retry-After': new Date(Date.now() + 20_000).toUTCString() }), ok);
    await makeClient().get('/x');
    expect(delays[0]).toBeGreaterThan(18_000);
    expect(delays[0]).toBeLessThanOrEqual(20_000);
  });

  test('Retry-After in the past means no wait; an unreadable one falls back to backoff', async () => {
    serve(
      json(429, {}, { 'Retry-After': 'Wed, 21 Oct 2015 07:28:00 GMT' }),
      json(429, {}, { 'Retry-After': 'soon' }),
      ok,
    );
    await makeClient().get('/x');
    expect(delays[0]).toBe(0);
    expect(delays[1]).toBeGreaterThanOrEqual(1500);
    expect(delays[1]).toBeLessThanOrEqual(2500);
  });

  test('a huge Retry-After does not overflow the timer', async () => {
    serve(json(429, {}, { 'Retry-After': '99999999999' }), ok);
    await makeClient().get('/x');
    expect(delays).toEqual([2 ** 31 - 1]);
  });

  test('a body that cannot be serialised fails without a request', async () => {
    serve(ok);
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(await failure<unknown>(makeClient().post('/x', circular))).toBeInstanceOf(TypeError);
    expect(requests).toHaveLength(0);
  });
});

describe('idempotency conflict (code 2004)', () => {
  const envelope = { message: 'Still processing', code: 2004, error_type: 'general.idempotency_conflict' };

  test('timeout, then 202 and 400 conflicts, resolves to the original response with one key', async () => {
    serve(stalledHeaders, json(202, envelope), json(400, envelope), ok);
    expect(await makeClient().post<unknown>('/x', { a: 1 })).toEqual({ data: 'ok' });
    expect(requests).toHaveLength(4);
    expect(new Set(sentKeys()).size).toBe(1);
    expect(sentKeys()[0]).toBeTruthy();
  });

  for (const status of [202, 400]) {
    test(`${status} on every attempt throws with the real status`, async () => {
      serve(json(status, envelope));
      const err = await failure(makeClient().post('/x', {}, { idempotencyKey: 'mine' }));
      expect(err.constructor).toBe(OwlPayAPIError);
      expect(err.status).toBe(status);
      expect(err.code).toBe(2004);
      expect(err.message).toBe('Still processing');
      expect(err.errorType).toBe('general.idempotency_conflict');
      expect(err.body).toEqual(envelope);
      expect(sentKeys()).toEqual(['mine', 'mine', 'mine', 'mine']);
      expect(delays).toHaveLength(3);
      expect(delays[0]).toBeGreaterThanOrEqual(750);
      expect(delays[0]).toBeLessThanOrEqual(1250);
    });

    test(`${status} with maxRetries 0 throws after one attempt`, async () => {
      serve(json(status, envelope));
      const err = await failure(makeClient({ maxRetries: 0 }).post('/x', {}));
      expect(err.code).toBe(2004);
      expect(requests).toHaveLength(1);
    });
  }

  test('Retry-After is used', async () => {
    serve(json(202, envelope, { 'Retry-After': '7' }), ok);
    await makeClient().post('/x', {});
    expect(delays).toEqual([7000]);
  });

  test('other 2xx bodies are returned untouched', async () => {
    const bodies = [
      { data: { id: 1 } },
      { data: null, code: 2004 },
      { message: 'm', code: 2005 },
      { message: 'm', code: '2004' },
      { message: 'done' },
      [envelope],
      null,
    ];
    for (const body of bodies) {
      requests = [];
      serve(json(202, body));
      expect(await makeClient().post<unknown>('/x', {})).toEqual(body);
      expect(requests).toHaveLength(1);
    }
  });
});

describe('createOwlPaySDK options', () => {
  test('maxRetries and timeoutMs reach the client', async () => {
    serve(stalledHeaders);
    const sdk = createOwlPaySDK(API_KEY, 'sandbox', { timeoutMs: TIMEOUT_MS, maxRetries: 1 });
    const err = await failure<OwlPayError>(sdk.customers.get('c1'));
    expect(err).toBeInstanceOf(OwlPayTimeoutError);
    expect(err.message).toContain(`${TIMEOUT_MS} ms`);
    expect(requests).toHaveLength(2);
  });

  test('undefined options keep the defaults', async () => {
    serve(json(500, {}));
    await failure(createOwlPaySDK(API_KEY, 'sandbox', { timeoutMs: undefined, maxRetries: undefined }).customers.get('c1'));
    expect(requests).toHaveLength(4);
    expect(delays.filter((ms) => ms === 30_000)).toHaveLength(4);
  });
});

describe('API key', () => {
  test('is not exposed by any error', async () => {
    const replies = [json(422, { message: 'm' }), html(403), stalledHeaders, () => Promise.reject(new TypeError('x'))];
    for (const reply of replies) {
      serve(reply);
      const err = await failure<OwlPayError>(makeClient({ maxRetries: 0 }).post('/x', {}));
      expect(new Headers(requests.at(-1)!.init.headers).get('X-API-KEY')).toBe(API_KEY);
      expect(Bun.inspect(err, { depth: 10 })).not.toContain(API_KEY);
      if (err instanceof OwlPayAPIError) expect(err.headers.has('X-API-KEY')).toBe(false);
    }
  });

  test('a key that is not a valid header value is rejected without echoing it', () => {
    let message = '';
    try {
      new OwlPayClient('secret\nkey');
    } catch (err) {
      message = (err as Error).message;
    }
    expect(message).toContain('not allowed in an HTTP header');
    expect(message).not.toContain('secret');
  });
});

describe('OwlPayError type', () => {
  test('existing casts and field reads compile', () => {
    const caught: unknown = new OwlPayAPIError('m', { status: 404, headers: new Headers(), body: {}, code: 2001 });
    const e = caught as OwlPayError;
    const both = caught as Error & OwlPayError;
    const status: number | undefined = e.status;
    const code: number | undefined = both.code;
    // @ts-expect-error `code` is a number
    const wrong: string | undefined = e.code;
    expect([status, code, Number(wrong)]).toEqual([404, 2001, 2001]);
    if (caught instanceof OwlPayAPIError) {
      const always: number = caught.status;
      expect(always).toBe(404);
    }
  });
});
