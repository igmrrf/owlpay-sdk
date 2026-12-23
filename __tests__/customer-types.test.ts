// Type-level tests: `tsc --noEmit` checks the @ts-expect-error lines; bun runs the trivial assertions.
import { describe, test, expect } from 'bun:test';
import type {
  CreateCustomerRequest,
  Customer,
  CustomerState,
  DeleteCustomerResponse,
  ListCustomersParams,
  Paginated,
  PaginatedResponse,
} from '../src/index.ts';
import { createOwlPaySDK, paginate, collectAll } from '../src/index.ts';

describe('CreateCustomerRequest (type level)', () => {
  test('accepts valid individual and business shapes', () => {
    const individual: CreateCustomerRequest = {
      type: 'individual',
      first_name: 'Alice',
      last_name: 'Smith',
      email: 'alice@example.com',
    };
    const individualFull: CreateCustomerRequest = {
      type: 'individual',
      first_name: 'Alice',
      middle_name: null,
      last_name: 'Smith',
      email: 'alice@example.com',
      phone_country_code: 'US',
      phone_number: '5550001234',
      birth_date: '1990-01-15',
      description: null,
      intermediary_fi_reference: 'Some FI',
      agreement_redirect_url: 'https://example.com/done',
      country: 'TW',
      identification_number: 'A123456789',
      address: { city: 'Taipei', street: 'Fuxing N. Rd.', country: 'TW', postal_code: '10491' },
    };
    const business: CreateCustomerRequest = {
      type: 'business',
      company_name: 'Harbor Demo LLC',
      email: 'finance@example.com',
      incorporation_date: '2015-06-20',
    };
    expect([individual, individualFull, business].length).toBe(3);
  });

  test('rejects invalid shapes', () => {
    // @ts-expect-error individual needs first_name and last_name
    const a: CreateCustomerRequest = { type: 'individual', email: 'a@b.co' };
    // @ts-expect-error business needs company_name
    const b: CreateCustomerRequest = { type: 'business', email: 'a@b.co' };
    // @ts-expect-error email is required
    const c: CreateCustomerRequest = { type: 'business', company_name: 'X' };
    // @ts-expect-error type is required
    const d: CreateCustomerRequest = { first_name: 'A', last_name: 'B', email: 'a@b.co' };
    // @ts-expect-error company_name is not an individual field
    const e: CreateCustomerRequest = { type: 'individual', first_name: 'A', last_name: 'B', email: 'a@b.co', company_name: 'X' };
    // @ts-expect-error unknown customer type
    const f: CreateCustomerRequest = { type: 'trust', company_name: 'X', email: 'a@b.co' };
    expect([a, b, c, d, e, f].length).toBe(6);
  });
});

describe('Customer (type level)', () => {
  test('accepts the documented business response (no names, no kyc_link)', () => {
    const business: Customer = {
      uuid: 'cus_1',
      object: 'customer',
      status: 'unfinished',
      state: 'not_started',
      type: 'business',
      company_name: 'Harbor Demo LLC',
      email: 'finance@example.com',
      phone_country_code: 'US',
      phone_number: '555-555-5678',
      is_bank_account_linkable: false,
      is_card_linkable: false,
      description: null,
      intermediary_fi_reference: null,
      created_at: '2026-10-05T04:55:23+00:00',
      updated_at: '2026-10-05T04:55:23+00:00',
      has_signed_agreement: false,
      agreement_link: 'https://x/agreements',
      verification_link: 'https://x/gokyb',
      rfi_link: null,
    };
    // Names and birth_date may be null.
    const nameless: Customer = { ...business, first_name: null, last_name: null, birth_date: null, kyc_link: null };
    expect(nameless.type).toBe('business');
  });

  test('rejects unknown state values and requires null checks on names', () => {
    // @ts-expect-error not a CustomerState
    const s: CustomerState = 'pending';
    const read = (c: Customer) =>
      // @ts-expect-error first_name may be null or undefined
      c.first_name.toUpperCase();
    expect([s, read].length).toBe(2);
  });
});

describe('list / delete / pagination types', () => {
  test('ListCustomersParams is typed', () => {
    const ok: ListCustomersParams = { type: 'business', status: 'verified', page: 2, created_from: '2026-01-01' };
    // @ts-expect-error status must be a CustomerStatus
    const bad: ListCustomersParams = { status: 'pending' };
    expect([ok, bad].length).toBe(2);
  });

  test('DeleteCustomerResponse data is null', () => {
    // @ts-expect-error data is always null
    const bad: DeleteCustomerResponse = { message: 'ok', data: 'x' };
    expect(bad.message).toBe('ok');
  });

  test('Paginated fits simple pagination and stays assignable to PaginatedResponse', () => {
    const simple: Paginated<number> = {
      data: [1],
      links: { first: null, prev: null, next: null },
      meta: { current_page: 1, from: 1, to: 1, per_page: 15, path: '/x' },
    };
    const legacy: PaginatedResponse<number> = { data: simple.data, meta: { ...simple.meta, path: '/x' } };
    expect(legacy.data).toEqual([1]);
  });
});

describe('paginate() inference (README example)', () => {
  test('literal filters infer narrow types that list() accepts', () => {
    const sdk = createOwlPaySDK('k');
    // Type-only: wrapped in a function so nothing is fetched.
    const run = () => collectAll(paginate((p) => sdk.customers.list(p), { type: 'individual' }));
    const runBad = () =>
      // @ts-expect-error 'trust' is not a CustomerType
      collectAll(paginate((p) => sdk.customers.list(p), { type: 'trust' }));
    expect([run, runBad].length).toBe(2);
  });
});
