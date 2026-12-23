// The `@ts-expect-error` lines are checked by `tsc --noEmit`; everything else runs against a fake `fetch`.
import { describe, test, expect, beforeEach, afterEach } from 'bun:test';
import { createOwlPaySDK, OwlPayAPIError } from '../src/index.ts';
import type {
  AcceptedIdentityDocument,
  ApplicationInfo,
  CreateRecipientRequest,
  Recipient,
  RecipientPayload,
  UpdateRecipientRequest,
} from '../src/index.ts';

const RECIPIENTS = '/api/v1/applications/recipients';
const originalFetch = globalThis.fetch;
let requests: { method: string; path: string; body: unknown; key: string | null }[];
let reply: (url: URL) => Response;

beforeEach(() => {
  requests = [];
  reply = () => Response.json({ data: {} });
  globalThis.fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    requests.push({
      method: init.method ?? 'GET',
      path: url.pathname + url.search,
      body: init.body ? JSON.parse(String(init.body)) : undefined,
      key: new Headers(init.headers).get('X-Idempotency-Key'),
    });
    return reply(url);
  }) as unknown as typeof fetch;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
});

const { lookups, recipients, application } = createOwlPaySDK('k', 'sandbox', { maxRetries: 0 });

const wire = {
  'destination.beneficiary_info.beneficiary_name': 'John Smith',
  'destination.payout_instrument.account_holder_name': 'John Smith',
  'destination.payout_instrument.account_number': '1234567890',
  'destination.payout_instrument.bank_name': 'HSBC Bank USA',
  'destination.payout_instrument.swift_code': 'HSBCUSHH',
  'destination.transfer_purpose': 'SALARY',
  'destination.is_self_transfer': false,
} satisfies RecipientPayload;

const saved: Recipient = {
  object: 'recipient',
  uuid: 'rcpt_1',
  name: 'Shared Wire',
  payload: wire,
  created_at: '2026-06-10T00:00:00+00:00',
  updated_at: '2026-06-10T00:00:00+00:00',
};

describe('lookups', () => {
  const calls: [name: string, call: () => Promise<unknown>, path: string][] = [
    [
      'getSupportedSourceCountries',
      () => lookups.getSupportedSourceCountries(),
      '/api/v1/countries/supported_source_countries',
    ],
    ['getSubdivisions', () => lookups.getSubdivisions('US'), '/api/v1/countries/US/subdivisions'],
    ['getIndustries', () => lookups.getIndustries('US'), '/api/v1/countries/US/industries'],
    ['getIdentityDocuments', () => lookups.getIdentityDocuments('US'), '/api/v1/countries/US/identity_documents'],
    ['getJobTitles', () => lookups.getJobTitles(), '/api/v1/job-titles'],
    ['getOccupations', () => lookups.getOccupations(), '/api/v2/customers/individual/occupations'],
    [
      'getIndividualSubdivisions',
      () => lookups.getIndividualSubdivisions('US'),
      '/api/v2/customers/individual/countries/US/subdivisions',
    ],
    [
      'getIndividualIdentityDocuments',
      () => lookups.getIndividualIdentityDocuments('US'),
      '/api/v2/customers/individual/countries/US/identity_documents',
    ],
  ];

  test.each(calls)('%s sends one GET to the documented path and returns the response as sent', async (_, call, path) => {
    const body = { data: [{ value: 'x', label: 'X' }] };
    reply = () => Response.json(body);
    expect(await call()).toEqual(body);
    expect(requests).toEqual([{ method: 'GET', path, body: undefined, key: null }]);
  });

  test('the country is encoded in every path that has one', async () => {
    const country = 'U/S?x=1#é';
    const encoded = 'U%2FS%3Fx%3D1%23%C3%A9';
    await lookups.getSubdivisions(country);
    await lookups.getIndustries(country);
    await lookups.getIdentityDocuments(country);
    await lookups.getIndividualSubdivisions(country);
    await lookups.getIndividualIdentityDocuments(country);
    expect(requests.map((r) => r.path)).toEqual([
      `/api/v1/countries/${encoded}/subdivisions`,
      `/api/v1/countries/${encoded}/industries`,
      `/api/v1/countries/${encoded}/identity_documents`,
      `/api/v2/customers/individual/countries/${encoded}/subdivisions`,
      `/api/v2/customers/individual/countries/${encoded}/identity_documents`,
    ]);
  });

  test('an invalid country throws the validation error', async () => {
    const message = 'The country must be a valid ISO 3166-1 alpha-2 code.';
    reply = () =>
      Response.json(
        { message, code: 2005, error_type: 'general.validation_error', errors: { country: [message] } },
        { status: 422 },
      );
    const err = await lookups.getIndustries('XX').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OwlPayAPIError);
    expect((err as OwlPayAPIError).code).toBe(2005);
    expect((err as OwlPayAPIError).errors).toEqual({ country: [message] });
  });

  test('responses are typed', async () => {
    reply = () => Response.json({ data: [{ type: 'NATIONAL_ID', required_parts: ['FRONT'], back_required: false }] });
    const { data } = await lookups.getIdentityDocuments('MY');
    const parts: string[] = data[0]!.required_parts;
    expect(parts).toEqual(['FRONT']);

    // Harbor can add document types and parts.
    const added: AcceptedIdentityDocument = { type: 'VISA', required_parts: ['SELFIE'], back_required: false };
    // @ts-expect-error back_required is always returned
    const incomplete: AcceptedIdentityDocument = { type: 'PASSPORT', required_parts: ['FRONT'] };
    expect([added, incomplete]).toHaveLength(2);
  });
});

describe('recipients', () => {
  test('create posts the name and the flat payload unchanged', async () => {
    reply = () => Response.json({ data: saved }, { status: 201 });
    const req: CreateRecipientRequest = { name: 'Shared Wire', payload: wire };
    expect(await recipients.create(req, 'my-key')).toEqual({ data: saved });
    expect(requests).toEqual([
      { method: 'POST', path: RECIPIENTS, body: { name: 'Shared Wire', payload: wire }, key: 'my-key' },
    ]);
  });

  test('get encodes the uuid', async () => {
    reply = () => Response.json({ data: { ...saved, customer_uuid: null } });
    const { data } = await recipients.get('rcpt/1 2');
    expect(data.customer_uuid).toBeNull();
    expect(requests).toEqual([{ method: 'GET', path: `${RECIPIENTS}/rcpt%2F1%202`, body: undefined, key: null }]);
  });

  test('update sends a PUT with only the fields given', async () => {
    reply = () => Response.json({ data: saved });
    await recipients.update('rcpt/1', { name: 'New name' }, 'my-key');
    await recipients.update('rcpt/1', { payload: wire }, 'my-key-2');
    expect(requests).toEqual([
      { method: 'PUT', path: `${RECIPIENTS}/rcpt%2F1`, body: { name: 'New name' }, key: 'my-key' },
      { method: 'PUT', path: `${RECIPIENTS}/rcpt%2F1`, body: { payload: wire }, key: 'my-key-2' },
    ]);
  });

  test('create and update generate a new idempotency key per call', async () => {
    await recipients.create({ name: 'A', payload: wire });
    await recipients.update('rcpt_1', { name: 'B' });
    const keys = requests.map((r) => r.key);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[0]).not.toBe(keys[1]);
  });

  test('delete encodes the uuid and returns the message', async () => {
    const body = { message: 'The application recipient was deleted successfully.', data: null };
    reply = () => Response.json(body);
    expect(await recipients.delete('rcpt/1')).toEqual(body);
    expect(requests).toEqual([{ method: 'DELETE', path: `${RECIPIENTS}/rcpt%2F1`, body: undefined, key: null }]);
  });

  test('an unknown recipient throws a 404 error', async () => {
    reply = () =>
      Response.json({ message: 'Not Found', code: 2001, error_type: 'general.resource_not_found' }, { status: 404 });
    const err = await recipients.get('nope').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OwlPayAPIError);
    expect((err as OwlPayAPIError).status).toBe(404);
  });
});

describe('recipients pagination', () => {
  /** "Simple" pagination: no `last_page` and no `links.last`, one recipient per page. */
  function simplePage(url: URL, pages: number): Response {
    const page = Number(url.searchParams.get('page') ?? 1);
    return Response.json({
      data: page <= pages ? [{ ...saved, uuid: `rcpt_${page}` }] : [],
      links: { first: null, last: null, prev: null, next: page < pages ? `${RECIPIENTS}?page=${page + 1}` : null },
      meta: { current_page: page, from: page, path: '/', per_page: 1, to: page, total: pages },
    });
  }

  test('list sends page, and no query without params', async () => {
    reply = (url) => simplePage(url, 3);
    const page = await recipients.list({ page: 2 });
    await recipients.list();
    expect(page.data[0]!.uuid).toBe('rcpt_2');
    expect(page.meta.last_page).toBeUndefined();
    expect(requests.map((r) => r.path)).toEqual([`${RECIPIENTS}?page=2`, RECIPIENTS]);
  });

  test('iterate walks every page and stops when links.next is null', async () => {
    reply = (url) => simplePage(url, 3);
    const uuids: string[] = [];
    for await (const recipient of recipients.iterate()) uuids.push(recipient.uuid);
    expect(uuids).toEqual(['rcpt_1', 'rcpt_2', 'rcpt_3']);
    expect(requests.map((r) => r.path)).toEqual([1, 2, 3].map((n) => `${RECIPIENTS}?page=${n}`));
  });

  test('iterate stops after an empty first page', async () => {
    reply = (url) => simplePage(url, 0);
    expect(await recipients.listAll()).toEqual([]);
    expect(requests).toHaveLength(1);
  });

  test('listAll starts at the given page', async () => {
    reply = (url) => simplePage(url, 3);
    expect((await recipients.listAll({ page: 2 })).map((r) => r.uuid)).toEqual(['rcpt_2', 'rcpt_3']);
  });

  test('an error on a later page is thrown', async () => {
    reply = (url) =>
      url.searchParams.get('page') === '2'
        ? Response.json({ message: 'Invalid API Key', code: 1002 }, { status: 401 })
        : simplePage(url, 3);
    const err = await recipients.listAll().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(OwlPayAPIError);
  });
});

describe('recipient payload types', () => {
  test('accept the documented payloads and any other destination path', () => {
    const payloads: RecipientPayload[] = [
      wire,
      {
        'destination.beneficiary_info.beneficiary_name': 'Acme Corp',
        'destination.payout_instrument.address': '0xdddddddddddddddddddddddddddddddddddddddd',
        'destination.payout_instrument.address_memo': '',
        'destination.transfer_purpose': 'TRANSFER_TO_OWN_ACCOUNT',
        'destination.is_self_transfer': true,
      },
      { 'destination.payout_instrument.mx_clabe': '032180000118359719', 'destination.some.new_path': 1 },
    ];
    expect(payloads).toHaveLength(3);
  });

  test('reject what the API does not accept', () => {
    // @ts-expect-error a nested object is not a flat map
    const nested: RecipientPayload = { destination: { transfer_purpose: 'SALARY' } };
    // @ts-expect-error paths start with `destination.`
    const outside: RecipientPayload = { 'source.country': 'US' };
    // @ts-expect-error is_self_transfer is a boolean
    const wrongType: RecipientPayload = { 'destination.is_self_transfer': 'false' };
    // @ts-expect-error name is required
    const noName: CreateRecipientRequest = { payload: wire };
    // @ts-expect-error payload is required
    const noPayload: CreateRecipientRequest = { name: 'A' };
    expect([nested, outside, wrongType, noName, noPayload]).toHaveLength(5);
  });

  test('update accepts either field, and null', () => {
    const updates: UpdateRecipientRequest[] = [{ name: 'A' }, { payload: wire }, { name: null, payload: null }];
    expect(updates).toHaveLength(3);
  });
});

describe('application', () => {
  test('getInfo sends GET /api/v1/applications/info and returns the envelope', async () => {
    const info: ApplicationInfo = {
      uuid: 'app_1',
      name: 'My Application',
      is_active: true,
      is_fee_configured: true,
      created_at: '2026-01-15T08:30:00+00:00',
      updated_at: '2026-03-20T14:22:10+00:00',
    };
    reply = () => Response.json({ data: info });
    expect(await application.getInfo()).toEqual({ data: info });
    expect(requests).toEqual([{ method: 'GET', path: '/api/v1/applications/info', body: undefined, key: null }]);
  });
});
