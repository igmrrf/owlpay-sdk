// Requests go through the real OwlPayClient with `fetch` replaced, so the assertions see the JSON that is sent.
import { afterEach, describe, expect, mock, test } from 'bun:test';
import {
  BusinessOnboardingService,
  createOwlPaySDK,
  IndividualOnboardingService,
  OwlPayAPIError,
  OwlPayError,
  OwlPayNetworkError,
  OwlPayRateLimitError,
  OwlPayTimeoutError,
} from '../src/index.ts';
import type { OwlPaySDK } from '../src/index.ts';
import * as fx from './onboarding-fixtures.ts';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

interface Sent {
  method: string;
  url: string;
  headers: Headers;
  body: unknown;
}

function stubFetch(respond: (init: RequestInit) => Response | Promise<Response>): Sent[] {
  const sent: Sent[] = [];
  globalThis.fetch = mock(async (url: string, init: RequestInit) => {
    sent.push({
      method: init.method!,
      url,
      headers: new Headers(init.headers),
      body: init.body ? JSON.parse(init.body as string) : null,
    });
    return respond(init);
  }) as unknown as typeof fetch;
  return sent;
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const sdk = (environment: 'sandbox' | 'production' = 'sandbox', timeoutMs = 1000) =>
  createOwlPaySDK('test-key', environment, { maxRetries: 0, timeoutMs });

const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const V1 = '/api/v1/customers/cus_1/onboarding';
const V2 = '/api/v2/customers/cus_1/individual/onboarding';

interface Case {
  name: string;
  call: (s: OwlPaySDK, customer: string, key?: string) => Promise<unknown>;
  method: string;
  path: string;
  body: unknown;
  status: number;
  reply: unknown;
}

const cases: Case[] = [
  {
    name: 'businessOnboarding.start',
    call: (s, c, k) => s.businessOnboarding.start(c, fx.business, k),
    method: 'POST', path: V1, body: fx.business, status: 202, reply: fx.businessProcessing,
  },
  {
    name: 'businessOnboarding.get',
    call: (s, c) => s.businessOnboarding.get(c),
    method: 'GET', path: V1, body: null, status: 200, reply: fx.businessActionRequired,
  },
  {
    name: 'businessOnboarding.update',
    call: (s, c, k) => s.businessOnboarding.update(c, { company_files: fx.business.company_files }, k),
    method: 'PATCH', path: V1, body: { company_files: fx.business.company_files }, status: 202,
    reply: fx.businessProcessing,
  },
  {
    name: 'individualOnboarding.start',
    call: (s, c, k) => s.individualOnboarding.start(c, fx.level1, k),
    method: 'POST', path: V2, body: fx.level1, status: 202, reply: fx.individualProcessing,
  },
  {
    name: 'individualOnboarding.get',
    call: (s, c) => s.individualOnboarding.get(c),
    method: 'GET', path: V2, body: null, status: 200, reply: fx.individualVerified,
  },
  {
    name: 'individualOnboarding.resubmit',
    call: (s, c, k) => s.individualOnboarding.resubmit(c, fx.level2, k),
    method: 'PATCH', path: V2, body: fx.level2, status: 202, reply: fx.individualProcessing,
  },
  {
    name: 'individualOnboarding.upgrade',
    call: (s, c, k) => s.individualOnboarding.upgrade(c, fx.toLevel2, k),
    method: 'POST', path: `${V2}/upgrade`, body: fx.toLevel2, status: 202, reply: fx.individualProcessing,
  },
];
const writes = cases.filter((c) => c.method !== 'GET');

describe('onboarding services', () => {
  test('are exported and reachable from createOwlPaySDK', () => {
    expect(sdk().businessOnboarding).toBeInstanceOf(BusinessOnboardingService);
    expect(sdk().individualOnboarding).toBeInstanceOf(IndividualOnboardingService);
  });

  test.each(cases)('$name sends the documented request and returns the response as sent', async (c) => {
    const sent = stubFetch(() => json(c.reply, c.status));
    expect(await c.call(sdk(), 'cus_1')).toEqual(c.reply as never);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.method).toBe(c.method);
    expect(sent[0]!.url).toBe(`https://harbor-sandbox.owlpay.com${c.path}`);
    expect(sent[0]!.body).toEqual(c.body);
  });

  test.each(cases)('$name works in production too', async (c) => {
    const sent = stubFetch(() => json(c.reply, c.status));
    await c.call(sdk('production'), 'cus_1');
    expect(sent[0]!.url).toBe(`https://harbor.owlpay.com${c.path}`);
  });

  test.each(cases)('$name encodes the customer uuid', async (c) => {
    const sent = stubFetch(() => json(c.reply, c.status));
    await c.call(sdk(), 'a/../b?c#d');
    expect(sent[0]!.url).toBe(`https://harbor-sandbox.owlpay.com${c.path.replace('cus_1', 'a%2F..%2Fb%3Fc%23d')}`);
  });

  test.each(writes)('$name sends your idempotency key', async (c) => {
    const sent = stubFetch(() => json(c.reply, c.status));
    await c.call(sdk(), 'cus_1', 'my-key');
    expect(sent[0]!.headers.get('X-Idempotency-Key')).toBe('my-key');
  });

  test.each(writes)('$name generates a new idempotency key per call', async (c) => {
    const sent = stubFetch(() => json(c.reply, c.status));
    await c.call(sdk(), 'cus_1');
    await c.call(sdk(), 'cus_1');
    const keys = sent.map((s) => s.headers.get('X-Idempotency-Key')!);
    expect(keys[0]).toMatch(UUID_PATTERN);
    expect(keys[1]).toMatch(UUID_PATTERN);
    expect(keys[0]).not.toBe(keys[1]);
  });

  test.each(cases.filter((c) => c.method === 'GET'))('$name sends no idempotency key', async (c) => {
    const sent = stubFetch(() => json(c.reply, c.status));
    await c.call(sdk(), 'cus_1');
    expect(sent[0]!.headers.has('X-Idempotency-Key')).toBe(false);
  });
});

describe('businessOnboarding.update()', () => {
  const { company, associated_persons, company_files } = fx.business;

  test('sends every section you pass', async () => {
    const sent = stubFetch(() => json(fx.businessProcessing, 202));
    await sdk().businessOnboarding.update('cus_1', { company, associated_persons, company_files });
    expect(sent[0]!.body).toEqual(fx.business);
  });

  test('leaves out a section that is undefined', async () => {
    const sent = stubFetch(() => json(fx.businessProcessing, 202));
    await sdk().businessOnboarding.update('cus_1', { company, associated_persons: undefined });
    expect(sent[0]!.body).toEqual({ company });
  });
});

describe('individualOnboarding.upgrade()', () => {
  test('sends only a reason for level 3 and returns requested_at', async () => {
    const sent = stubFetch(() => json(fx.level3Requested, 202));
    const { data } = await sdk().individualOnboarding.upgrade('cus_1', fx.toLevel3);
    expect(sent[0]!.body).toEqual(fx.toLevel3);
    expect(data.status).toBe('requested');
    expect(data.requested_at).toBe('2026-09-09T07:40:00+00:00');
  });
});

describe('onboarding errors', () => {
  const secrets = [fx.SSN, fx.TAX_ID, fx.IMAGE, fx.FILE];

  /** Everything an error prints or serialises, down the `cause` chain. */
  function printed(err: unknown): string {
    const parts: string[] = [];
    for (let e = err; e instanceof Error; e = e.cause) parts.push(String(e), e.stack ?? '', JSON.stringify(e));
    return parts.join('\n');
  }

  async function failure(call: () => Promise<unknown>): Promise<OwlPayError> {
    const err = await call().then(() => undefined, (e: unknown) => e);
    expect(err).toBeInstanceOf(OwlPayError);
    return err as OwlPayError;
  }



  const failures: [string, (init: RequestInit) => Response | Promise<Response>, typeof OwlPayError][] = [
    ['a validation error', () => json({ message: 'The ssn is invalid.', code: 2005, errors: { ssn: ['invalid'] } }, 422), OwlPayAPIError],
    ['an error without a message', () => json({}, 500), OwlPayAPIError],
    ['a rate limit', () => new Response('<html></html>', { status: 403, headers: { 'Content-Type': 'text/html' } }), OwlPayRateLimitError],
    ['a 2xx that is not JSON', () => new Response('oops', { status: 202 }), OwlPayError],
    ['a network error', () => Promise.reject(new TypeError('fetch failed')), OwlPayNetworkError],
    [
      'a timeout',
      (init) => new Promise((_, reject) => init.signal!.addEventListener('abort', () => reject(new Error('aborted')))),
      OwlPayTimeoutError,
    ],
  ];

  for (const [name, respond, ErrorClass] of failures) {
    test.each(writes)(`$name does not put request data in ${name}`, async (c) => {
      const sent = stubFetch(respond);
      const err = await failure(() => c.call(sdk('sandbox', 10), 'cus_1'));
      expect(err).toBeInstanceOf(ErrorClass);
      // The request did carry the data, so the check below means something.
      if (c.body !== fx.level1) expect(secrets.some((s) => JSON.stringify(sent[0]!.body).includes(s))).toBe(true);
      for (const secret of secrets) expect(printed(err)).not.toContain(secret);
    });
  }

  test('keeps the code and details of a submission that is already in review', async () => {
    const message = "This customer's verification has been submitted and is awaiting review.";
    const body = {
      message,
      error: message,
      code: 2302,
      error_type: 'onboarding.already_active',
      details: { onboarding_uuid: 'onb_1', onboarding_status: 'submitted', submitted_at: '2026-09-09T07:40:00+00:00' },
    };
    stubFetch(() => json(body, 409));
    const err = (await failure(() => sdk().individualOnboarding.start('cus_1', fx.level2))) as OwlPayAPIError;
    expect([err.status, err.code, err.errorType]).toEqual([409, 2302, 'onboarding.already_active']);
    expect(err.message).toBe(message);
    expect(err.body).toEqual(body);
  });
});
