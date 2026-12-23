// Requests go through the real OwlPayClient with `fetch` replaced, so the assertions see what is sent.
// The @ts-expect-error lines are checked by `tsc --noEmit`.
import { describe, test, expect, mock, afterEach } from 'bun:test';
import { BalanceAccountsService, createOwlPaySDK, DepositAccountsService, OwlPayAPIError } from '../src/index.ts';
import type {
  BalanceAccount,
  CreateDepositAccountDestination,
  CreateDepositAccountRequest,
  DepositAccountBeneficiaryInfo,
  RequestBalanceAccountRequest,
  SimulateBalanceAccountPaymentRequest,
  SimulateDepositAccountPaymentRequest,
  UpdateDepositAccountRequest,
} from '../src/index.ts';
import * as docs from './deposit-balance-fixtures.ts';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

interface Sent {
  method: string;
  url: string;
  rawBody: unknown;
  body: unknown;
  idempotencyKey: string | null;
}

/** Answer request N with `replies[N]` and record what was sent. */
function stubFetch(replies: unknown[], status = 200): Sent[] {
  const sent: Sent[] = [];
  globalThis.fetch = mock(async (url: string, init: RequestInit) => {
    sent.push({
      method: init.method!,
      url: url.replace('https://harbor-sandbox.owlpay.com', ''),
      rawBody: init.body ?? null,
      body: init.body ? JSON.parse(init.body as string) : null,
      idempotencyKey: new Headers(init.headers).get('X-Idempotency-Key'),
    });
    if (sent.length > replies.length) throw new Error(`unexpected request ${sent.length}`);
    return new Response(JSON.stringify(replies[sent.length - 1]), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return sent;
}

const sdk = (environment: 'sandbox' | 'production' = 'sandbox') =>
  createOwlPaySDK('test-key', environment, { maxRetries: 0 });

const beneficiary: DepositAccountBeneficiaryInfo = {
  beneficiary_name: 'John Doe',
  beneficiary_dob: '1990-01-01',
  beneficiary_id_doc_number: '12345678',
  beneficiary_address: {
    street: '123 4th Ave S',
    city: 'Minneapolis',
    state_province: 'MN',
    postal_code: '55416',
    country: 'US',
  },
};

// The request example of the guide.
const ownAccount: CreateDepositAccountRequest = {
  source_country: 'US',
  destination: {
    type: 'external_address',
    asset: 'USDC',
    chain: 'ethereum',
    address: '0x76da4165da3d87b0dfcfeb867a31a0d7ab9884a5',
    is_self_transfer: true,
    transfer_purpose: 'TRANSFER_TO_OWN_ACCOUNT',
    beneficiary_receiving_wallet_type: 'non_custodial',
    beneficiary_institution_name: 'Self-hosted wallet',
  },
};

// The request example of the API reference.
const thirdParty: CreateDepositAccountRequest = {
  source_country: 'US',
  destination: {
    asset: 'USDC',
    type: 'external_address',
    chain: 'ethereum',
    address: '0x1234567890abcdef1234567890abcdef12345678',
    memo: null,
    transfer_purpose: 'SALARY',
    is_self_transfer: true,
    beneficiary_receiving_wallet_type: 'non_custodial',
    beneficiary_institution_name: 'Acme Inc.',
    beneficiary_info: beneficiary,
  },
  application_reference_id: 'ref-0001',
  commission: { percentage: 1.5, amount: 0.5 },
};

const simulateDeposit: SimulateDepositAccountPaymentRequest = {
  amount: 1000,
  method: 'DOMESTIC_WIRE',
  sender_name: 'John Doe',
};
const simulateTopup: SimulateBalanceAccountPaymentRequest = { amount: 3000, method: 'ACH_PUSH', sender_name: 'John Doe' };

test('both services are exported and reachable from createOwlPaySDK', () => {
  expect(sdk().depositAccounts).toBeInstanceOf(DepositAccountsService);
  expect(sdk().balanceAccounts).toBeInstanceOf(BalanceAccountsService);
});

describe('mutating methods', () => {
  type Call = (key?: string) => Promise<unknown>;
  const retarget: UpdateDepositAccountRequest = {
    destination: {
      type: 'external_address',
      asset: 'USDC',
      chain: 'arbitrum',
      address: '0x567890abcdef1234567890abcdef1234567890ab',
      is_self_transfer: true,
      transfer_purpose: 'TRANSFER_TO_OWN_ACCOUNT',
      beneficiary_receiving_wallet_type: 'non_custodial',
      beneficiary_institution_name: 'Self-hosted wallet',
    },
  };
  const topupFee: RequestBalanceAccountRequest = { topup_fee: { fixed: '5.00', bps: 0 } };

  const cases: [name: string, call: Call, method: string, path: string, body: unknown, reply: unknown][] = [
    ['depositAccounts.create', (key) => sdk().depositAccounts.create('cus/1 a', ownAccount, key), 'POST', '/api/v1/customers/cus%2F1%20a/deposit_accounts', ownAccount, docs.createdDepositAccount],
    ['depositAccounts.create for a third party', (key) => sdk().depositAccounts.create('cus_1', thirdParty, key), 'POST', '/api/v1/customers/cus_1/deposit_accounts', thirdParty, docs.createdDepositAccount],
    ['depositAccounts.update', (key) => sdk().depositAccounts.update('dep/1 a', retarget, key), 'PATCH', '/api/v1/deposit_accounts/dep%2F1%20a', retarget, docs.updatedDepositAccount],
    ['depositAccounts.simulatePayment', (key) => sdk().depositAccounts.simulatePayment('dep/1 a', simulateDeposit, key), 'POST', '/api/v1/deposit_accounts/dep%2F1%20a/simulate_payment', simulateDeposit, docs.simulatedDeposits[0]],
    ['balanceAccounts.request', (key) => sdk().balanceAccounts.request('cus/1 a', topupFee, key), 'POST', '/api/v2/customers/cus%2F1%20a/balance_account', topupFee, docs.requestedBalanceAccounts[0]],
    ['balanceAccounts.request without a fee', (key) => sdk().balanceAccounts.request('cus_1', undefined, key), 'POST', '/api/v2/customers/cus_1/balance_account', {}, docs.requestedBalanceAccounts[1]],
    ['balanceAccounts.simulatePayment', (key) => sdk().balanceAccounts.simulatePayment('cus/1 a', simulateTopup, key), 'POST', '/api/v2/customers/cus%2F1%20a/balance_account/simulate_payment', simulateTopup, docs.simulatedTopups[0]],
  ];

  test.each(cases)('%s', async (_name, call, method, path, body, reply) => {
    const sent = stubFetch([reply, reply]);

    expect(await call('my-key')).toEqual(reply as object);
    await call();

    expect(sent.map((s) => [s.method, s.url])).toEqual([[method, path], [method, path]]);
    expect(sent[0]!.body).toStrictEqual(body);
    expect(sent[0]!.idempotencyKey).toBe('my-key');
    expect(sent[1]!.idempotencyKey).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('reading methods', () => {
  const cases: [name: string, call: () => Promise<unknown>, url: string, reply: unknown][] = [
    ['depositAccounts.get', () => sdk().depositAccounts.get('dep/1 a'), '/api/v1/deposit_accounts/dep%2F1%20a', docs.activeDepositAccount],
    ['depositAccounts.list', () => sdk().depositAccounts.list('cus/1 a'), '/api/v1/customers/cus%2F1%20a/deposit_accounts', docs.depositAccountPage],
    ['depositAccounts.list with page and per_page', () => sdk().depositAccounts.list('cus_1', { page: 2, per_page: 5 }), '/api/v1/customers/cus_1/deposit_accounts?page=2&per_page=5', docs.depositAccountPage],
    ['balanceAccounts.get', () => sdk().balanceAccounts.get('cus/1 a'), '/api/v2/customers/cus%2F1%20a/balance_account', docs.balanceAccounts[0]],
    ['balanceAccounts.listTransactions', () => sdk().balanceAccounts.listTransactions('cus/1 a', { cursor: 'a+b=', limit: 5 }), '/api/v2/customers/cus%2F1%20a/balance_account/transactions?cursor=a%2Bb%3D&limit=5', docs.transactionPage],
    ['balanceAccounts.listCryptoDeposits', () => sdk().balanceAccounts.listCryptoDeposits('cus/1 a', { cursor: null }), '/api/v2/customers/cus%2F1%20a/balance_account/crypto_deposits', docs.cryptoDepositPage],
    ['balanceAccounts.getDepositAddresses', () => sdk().balanceAccounts.getDepositAddresses('cus/1 a'), '/api/v2/customers/cus%2F1%20a/balance_account/deposit_addresses', docs.depositAddresses[0]],
  ];

  test.each(cases)('%s', async (_name, call, url, reply) => {
    const sent = stubFetch([reply]);
    expect(await call()).toEqual(reply as object);
    expect(sent).toEqual([{ method: 'GET', url, rawBody: null, body: null, idempotencyKey: null }]);
  });

  test('getDepositAddresses() returns minimum next to data, also when no address is assigned', async () => {
    stubFetch(docs.depositAddresses);
    const assigned = await sdk().balanceAccounts.getDepositAddresses('cus_1');
    const empty = await sdk().balanceAccounts.getDepositAddresses('cus_1');
    expect([assigned.minimum, assigned.data[1]!.chains]).toEqual(['50.00', ['solana']]);
    expect(empty).toEqual({ data: [], minimum: '50.00' });
  });
});

describe('walking the lists', () => {
  test('depositAccounts.iterate() and listAll() walk the pages and keep per_page', async () => {
    const [account] = docs.depositAccountPage.data;
    const page = (n: number) => ({
      data: [{ ...account!, id: `dep_${n}` }],
      links: { first: null, last: null, prev: null, next: n < 2 ? '/?page=2' : null },
      meta: { current_page: n, from: n, path: '/', per_page: 1, to: n, total: 2 },
    });
    const sent = stubFetch([page(1), page(2), page(2)]);

    const all = await sdk().depositAccounts.listAll('cus_1', { per_page: 1 });
    expect(all.map((a) => a.id)).toEqual(['dep_1', 'dep_2']);
    for await (const a of sdk().depositAccounts.iterate('cus_1', { page: 2 })) expect(a.id).toBe('dep_2');

    const path = '/api/v1/customers/cus_1/deposit_accounts';
    expect(sent.map((s) => s.url)).toEqual([`${path}?per_page=1&page=1`, `${path}?per_page=1&page=2`, `${path}?page=2`]);
  });

  const base = '/api/v2/customers/cus_1/balance_account';
  const lists: [
    name: string,
    path: string,
    item: { id: string },
    listAll: (p: { limit: number }) => Promise<{ id: string }[]>,
    iterate: () => AsyncGenerator<{ id: string }>,
  ][] = [
    ['transactions', `${base}/transactions`, docs.transactionPage.data[0]!, (p) => sdk().balanceAccounts.listAllTransactions('cus_1', p), () => sdk().balanceAccounts.iterateTransactions('cus_1')],
    ['crypto deposits', `${base}/crypto_deposits`, docs.cryptoDepositPage.data[0]!, (p) => sdk().balanceAccounts.listAllCryptoDeposits('cus_1', p), () => sdk().balanceAccounts.iterateCryptoDeposits('cus_1')],
  ];

  test.each(lists)('balance account %s follow next_cursor', async (_name, path, item, listAll, iterate) => {
    const first = { data: [{ ...item, id: 'x1' }], next_cursor: 'c 1' };
    const last = { data: [{ ...item, id: 'x2' }], next_cursor: null };
    const sent = stubFetch([first, last, first]);
    const params = Object.freeze({ limit: 1 });

    expect((await listAll(params)).map((x) => x.id)).toEqual(['x1', 'x2']);
    for await (const x of iterate()) {
      expect(x.id).toBe('x1');
      break;
    }

    expect(sent.map((s) => s.url)).toEqual([`${path}?limit=1`, `${path}?limit=1&cursor=c+1`, path]);
  });
});

test('both simulatePayment methods throw in production without sending a request', () => {
  const sent = stubFetch([]);
  const production = sdk('production');
  expect(() => production.depositAccounts.simulatePayment('dep_1', simulateDeposit)).toThrow('sandbox');
  expect(() => production.balanceAccounts.simulatePayment('cus_1', simulateTopup)).toThrow('sandbox');
  expect(sent).toHaveLength(0);
});

test('request() for a customer that cannot have an account throws the documented 422', async () => {
  const message = 'A USD account is not available for this customer.';
  stubFetch([{ message, error: message, code: 3112, error_type: 'transfer.balance_account_unavailable' }], 422);
  const err = await sdk().balanceAccounts.request('cus_1').catch((e: unknown) => e);
  expect(err).toBeInstanceOf(OwlPayAPIError);
  expect(err).toMatchObject({ status: 422, code: 3112, errorType: 'transfer.balance_account_unavailable' });
});

describe('types', () => {
  test('a balance account has bank details and a balance only once status is narrowed to active', () => {
    const describeAccount = (account: BalanceAccount): string | null => {
      // @ts-expect-error not on every status
      void account.balance;
      // @ts-expect-error not on every status
      void account.account_number;
      if (account.status === 'active') return account.balance.spendable;
      // @ts-expect-error only when active
      void account.topup_fee;
      return account.unavailable_reason;
    };
    expect(docs.balanceAccounts.map(({ data }) => describeAccount(data))).toEqual([
      '1471.25', null, null, 'country_not_eligible',
    ]);
  });

  test('create destinations: each kind needs its own fields', () => {
    const wallet = { beneficiary_receiving_wallet_type: 'custodial', beneficiary_institution_name: 'Acme Inc.' } as const;
    const own = { ...wallet, transfer_purpose: 'TRANSFER_TO_OWN_ACCOUNT' } as const;
    const valid: CreateDepositAccountDestination[] = [
      { ...own, type: 'wallet', wallet_uuid: 'wallet_1' },
      { ...own, type: 'external_address', chain: 'arc', address: '0x1' },
    ];
    // @ts-expect-error a wallet needs wallet_uuid
    const a: CreateDepositAccountDestination = { ...own, type: 'wallet' };
    // @ts-expect-error an external address needs chain
    const b: CreateDepositAccountDestination = { ...own, type: 'external_address', address: '0x1' };
    // @ts-expect-error an external address needs address
    const c: CreateDepositAccountDestination = { ...own, type: 'external_address', chain: 'base' };
    // @ts-expect-error unknown chain
    const d: CreateDepositAccountDestination = { ...own, type: 'external_address', chain: 'tron', address: 'T1' };
    // @ts-expect-error Harbor rejects beneficiary_info for an own account
    const e: CreateDepositAccountDestination = { ...own, type: 'wallet', wallet_uuid: 'w', beneficiary_info: beneficiary };
    // @ts-expect-error any other purpose needs beneficiary_info
    const f: CreateDepositAccountDestination = { ...wallet, type: 'wallet', wallet_uuid: 'w', transfer_purpose: 'SALARY', is_self_transfer: false };
    // @ts-expect-error any other purpose needs is_self_transfer
    const g: CreateDepositAccountDestination = { ...wallet, type: 'wallet', wallet_uuid: 'w', transfer_purpose: 'SALARY', beneficiary_info: beneficiary };
    // @ts-expect-error the wallet fields are always needed
    const h: CreateDepositAccountDestination = { type: 'wallet', wallet_uuid: 'w', transfer_purpose: 'TRANSFER_TO_OWN_ACCOUNT' };
    // @ts-expect-error postal_code is required
    const i: DepositAccountBeneficiaryInfo = { ...beneficiary, beneficiary_address: { street: 's', city: 'c', country: 'US' } };
    // @ts-expect-error destination is required
    const j: CreateDepositAccountRequest = { source_country: 'US' };
    expect([...valid, a, b, c, d, e, f, g, h, i, j]).toHaveLength(12);
  });

  test('updates need at least one field, and can only disable', () => {
    const valid: UpdateDepositAccountRequest[] = [
      { status: 'disabled' },
      { commission: { percentage: 1 } },
      { destination: { type: 'wallet', wallet_uuid: 'w' }, commission: {}, status: 'disabled' },
    ];
    // @ts-expect-error at least one field
    const a: UpdateDepositAccountRequest = {};
    // @ts-expect-error only disabled is accepted
    const b: UpdateDepositAccountRequest = { status: 'active' };
    // @ts-expect-error a destination needs a type
    const c: UpdateDepositAccountRequest = { destination: { chain: 'base', address: '0x1' } };
    expect([...valid, a, b, c]).toHaveLength(6);
  });

  test('request amounts are numbers, except the fixed top-up fee; response amounts keep their documented type', () => {
    // @ts-expect-error a number, not a string
    const a: SimulateDepositAccountPaymentRequest = { amount: '1000' };
    // @ts-expect-error amount is required
    const b: SimulateBalanceAccountPaymentRequest = { method: 'ACH_PUSH' };
    // @ts-expect-error fixed is a decimal string
    const c: RequestBalanceAccountRequest = { topup_fee: { fixed: 5, bps: 0 } };
    // @ts-expect-error bps is required
    const d: RequestBalanceAccountRequest = { topup_fee: { fixed: '5.00' } };
    // @ts-expect-error WIRE is only an alias for deposit accounts
    const e: SimulateBalanceAccountPaymentRequest = { amount: 1, method: 'WIRE' };
    const signed: string = docs.transactionPage.data[0]!.amount;
    const percentage: number = docs.activeDepositAccount.data.commission.percentage;
    expect([a, b, c, d, e]).toHaveLength(5);
    expect([signed, percentage]).toEqual(['-1008.90', 0.5]);
  });
});
