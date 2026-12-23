// The type-level checks, including the @ts-expect-error lines, are verified by `tsc --noEmit`.
import { test, expect, mock, afterEach } from 'bun:test';
import { createOwlPaySDK } from '../src/index.ts';
import type { LinkedBankAccount, LinkedBankAccountsResponse } from '../src/index.ts';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

function stubFetch(reply: unknown): string[] {
  const sent: string[] = [];
  globalThis.fetch = mock(async (url: string, init: RequestInit) => {
    sent.push(`${init.method} ${new URL(url).pathname}`);
    return new Response(JSON.stringify(reply), { headers: { 'Content-Type': 'application/json' } });
  }) as unknown as typeof fetch;
  return sent;
}

const sdk = () => createOwlPaySDK('test-key', 'sandbox', { maxRetries: 0 });

// The response examples of the API reference.
const listed: LinkedBankAccountsResponse = {
  data: [
    {
      id: 'acc_12345',
      name: 'Checking Account',
      type: 'CHECKING',
      last4_digits: '1234',
      institution_name: 'Chase Bank',
      connection_status: 'CONNECTED',
    },
  ],
};
const retrieved: { data: LinkedBankAccount } = { data: { ...listed.data[0]!, id: 'clbacc_12345' } };

test('list() returns the documented accounts, with the flat fields readable without a check', async () => {
  const sent = stubFetch(listed);
  const res = await sdk().bankAccounts.list('cus_1');
  expect(res).toEqual(listed);
  for (const account of res.data) {
    const fields: string[] = [account.last4_digits, account.institution_name, account.connection_status];
    expect(fields).toEqual(['1234', 'Chase Bank', 'CONNECTED']);
  }
  expect(sent).toEqual(['GET /api/v1/customers/cus_1/linked-bank-accounts']);
});

test('get() returns the documented account', async () => {
  const sent = stubFetch(retrieved);
  const { data: account } = await sdk().bankAccounts.get('cus_1', 'clbacc_12345');
  expect(account).toEqual(retrieved.data);
  expect(sent).toEqual(['GET /api/v1/customers/cus_1/linked-bank-accounts/clbacc_12345']);
});

test('types: open values, required flat fields and an optional `connection`', () => {
  const account: LinkedBankAccount = {
    ...retrieved.data,
    type: 'A_LATER_TYPE',
    connection_status: 'A_LATER_STATUS',
  };
  // @ts-expect-error `connection` can be missing
  expect(() => account.connection.status).toThrow(TypeError);
  expect(account.connection?.status).toBeUndefined();

  // @ts-expect-error the flat fields are required
  const missing: LinkedBankAccount = { id: 'clbacc_1', name: 'Checking', type: 'CHECKING' };
  expect(missing).toBeDefined();
});
