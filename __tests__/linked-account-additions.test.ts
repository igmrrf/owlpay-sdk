// Requests go through the real OwlPayClient with `fetch` replaced, so the assertions see what is sent.
// The @ts-expect-error lines are checked by `tsc --noEmit`.
import { describe, test, expect, mock, afterEach } from 'bun:test';
import { createOwlPaySDK, OwlPayAPIError } from '../src/index.ts';
import type { BankWidgetResponse, SyncBankAccountsResponse, UnlinkResponse } from '../src/index.ts';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

interface Sent {
  method: string;
  url: string;
  body: unknown;
  contentType: string | null;
  idempotencyKey: string | null;
}

/** Answer every request with the same reply and record what was sent. `null` is an empty body. */
function stubFetch(reply: unknown, status = 200): Sent[] {
  const sent: Sent[] = [];
  globalThis.fetch = mock(async (url: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    sent.push({
      method: init.method!,
      url: url.replace('https://harbor-sandbox.owlpay.com', ''),
      body: init.body ?? null,
      contentType: headers.get('Content-Type'),
      idempotencyKey: headers.get('X-Idempotency-Key'),
    });
    return reply === null
      ? new Response(null, { status })
      : new Response(JSON.stringify(reply), { status, headers: { 'Content-Type': 'application/json' } });
  }) as unknown as typeof fetch;
  return sent;
}

const sdk = () => createOwlPaySDK('test-key', 'sandbox', { maxRetries: 0 });

// The response examples of the API reference.
const synced: SyncBankAccountsResponse = { message: 'Sync task initiated' };
const updateWidget: BankWidgetResponse = {
  data: { widget_url: 'https://bank-connection.owlpay.com/update?token=...' },
};
const bankAccountUnlinked: UnlinkResponse = {
  message: 'The linked bank account was unlinked successfully.',
  data: null,
};
const cardUnlinked: UnlinkResponse = { message: 'The card was unlinked successfully.', data: null };

function errorBody(message: string, code: number, errorType: string, details?: object) {
  return { message, error: message, code, error_type: errorType, ...(details && { details }) };
}

/** The error a call rejects with. Fails when the call resolves. */
async function rejection(call: Promise<unknown>): Promise<OwlPayAPIError> {
  const err = await call.then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(OwlPayAPIError);
  return err as OwlPayAPIError;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('requests', () => {
  const calls = [
    {
      name: 'bankAccounts.sync',
      call: (key?: string) => sdk().bankAccounts.sync('cus/1 ?', key),
      method: 'POST',
      url: '/api/v1/customers/cus%2F1%20%3F/bank-connections/sync',
      status: 202,
      reply: synced,
    },
    {
      name: 'bankAccounts.getUpdateWidgetUrl',
      call: (key?: string) => sdk().bankAccounts.getUpdateWidgetUrl('cus/1 ?', 'clbacc/1#', key),
      method: 'POST',
      url: '/api/v1/customers/cus%2F1%20%3F/bank-connections/clbacc%2F1%23/widget-update-url',
      status: 200,
      reply: updateWidget,
    },
    {
      name: 'bankAccounts.unlink',
      call: () => sdk().bankAccounts.unlink('cus/1 ?', 'clbacc/1#'),
      method: 'DELETE',
      url: '/api/v1/customers/cus%2F1%20%3F/linked-bank-accounts/clbacc%2F1%23',
      status: 200,
      reply: bankAccountUnlinked,
    },
    {
      name: 'cards.unlink',
      call: () => sdk().cards.unlink('cus/1 ?', 'card/1#'),
      method: 'DELETE',
      url: '/api/v1/customers/cus%2F1%20%3F/cards/card%2F1%23',
      status: 200,
      reply: cardUnlinked,
    },
  ];

  for (const { name, call, method, url, status, reply } of calls) {
    test(`${name} sends ${method} to the encoded path without a body and returns the response as sent`, async () => {
      const sent = stubFetch(reply, status);
      expect(await call()).toEqual(reply as never);
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ method, url, body: null, contentType: null });
    });

    if (method === 'POST') {
      test(`${name} sends your idempotency key, or a new UUID per call`, async () => {
        const sent = stubFetch(reply, status);
        await call('my-key');
        await call();
        await call();
        expect(sent[0]!.idempotencyKey).toBe('my-key');
        expect(sent[1]!.idempotencyKey).toMatch(UUID);
        expect(sent[2]!.idempotencyKey).toMatch(UUID);
        expect(sent[1]!.idempotencyKey).not.toBe(sent[2]!.idempotencyKey);
      });
    } else {
      test(`${name} sends no idempotency key`, async () => {
        const sent = stubFetch(reply, status);
        await call();
        expect(sent[0]!.idempotencyKey).toBeNull();
      });
    }
  }
});

describe('wallets.delete', () => {
  test('sends DELETE to the encoded path and resolves to undefined on an empty 204', async () => {
    const sent = stubFetch(null, 204);
    expect(await sdk().wallets.delete('wallet/1 ?')).toBeUndefined();
    expect(sent).toEqual([
      {
        method: 'DELETE',
        url: '/api/v1/wallets/wallet%2F1%20%3F',
        body: null,
        contentType: null,
        idempotencyKey: null,
      },
    ]);
  });

  test('rejects when the wallet does not exist', async () => {
    stubFetch(errorBody('Resource not found.', 2001, 'general.resource_not_found'), 404);
    expect(await rejection(sdk().wallets.delete('wallet_1'))).toMatchObject({
      status: 404,
      errorType: 'general.resource_not_found',
    });
  });
});

describe('unlink errors', () => {
  const details = { transfer_uuids: ['transfer_abc123'] };

  test('cards.unlink rejects with 409 and the open transfers while the card is in use, without a retry', async () => {
    const sent = stubFetch(errorBody('The card is still used.', 6006, 'card.in_use', details), 409);
    const err = await rejection(createOwlPaySDK('test-key').cards.unlink('cus_1', 'card_1'));
    expect(err).toMatchObject({ status: 409, code: 6006, errorType: 'card.in_use', body: { details } });
    expect(sent).toHaveLength(1);
  });

  test('bankAccounts.unlink rejects with 409 and the open transfers while the account is in use, without a retry', async () => {
    const sent = stubFetch(errorBody('The account is still used.', 5007, 'bank_connection.in_use', details), 409);
    const err = await rejection(createOwlPaySDK('test-key').bankAccounts.unlink('cus_1', 'clbacc_1'));
    expect(err).toMatchObject({ status: 409, code: 5007, errorType: 'bank_connection.in_use', body: { details } });
    expect(sent).toHaveLength(1);
  });

  test('cards.unlink rejects with 502 when the card provider fails', async () => {
    stubFetch(errorBody('Failed to unlink the card.', 6005, 'card.failed_to_unlink'), 502);
    expect(await rejection(sdk().cards.unlink('cus_1', 'card_1'))).toMatchObject({
      status: 502,
      code: 6005,
      errorType: 'card.failed_to_unlink',
    });
  });

  test('bankAccounts.unlink rejects with 502 when the bank connection provider fails', async () => {
    stubFetch(errorBody('Failed to unlink the account.', 5006, 'bank_connection.failed_to_unlink'), 502);
    expect(await rejection(sdk().bankAccounts.unlink('cus_1', 'clbacc_1'))).toMatchObject({
      status: 502,
      code: 5006,
      errorType: 'bank_connection.failed_to_unlink',
    });
  });
});

describe('sync and reconnect errors', () => {
  test('bankAccounts.sync rejects when the sync fails', async () => {
    stubFetch(errorBody('Failed to sync bank connection data.', 5002, 'bank_connection.failed_to_sync'), 400);
    expect(await rejection(sdk().bankAccounts.sync('cus_1'))).toMatchObject({ status: 400, code: 5002 });
  });

  test('bankAccounts.sync rejects a 202 that is an idempotency conflict', async () => {
    stubFetch(errorBody('Request in progress.', 2004, 'general.idempotency_conflict'), 202);
    expect(await rejection(sdk().bankAccounts.sync('cus_1', 'my-key'))).toMatchObject({ status: 202, code: 2004 });
  });

  test('bankAccounts.getUpdateWidgetUrl rejects when no URL can be made', async () => {
    stubFetch(errorBody('Failed.', 5005, 'bank_connection.failed_to_generate_update_widget_url'), 400);
    expect(await rejection(sdk().bankAccounts.getUpdateWidgetUrl('cus_1', 'clbacc_1'))).toMatchObject({
      status: 400,
      code: 5005,
    });
  });
});

test('types: responses match the documented shapes and arguments are required', () => {
  const check = async () => {
    const { bankAccounts, cards, wallets } = sdk();
    const message: string = (await bankAccounts.sync('cus_1')).message;
    // @ts-expect-error a sync response has no `data`
    (await bankAccounts.sync('cus_1')).data;
    const url: string = (await bankAccounts.getUpdateWidgetUrl('cus_1', 'clbacc_1')).data.widget_url;
    const nothing: null = (await cards.unlink('cus_1', 'card_1')).data;
    const none: void = await wallets.delete('wallet_1');
    // @ts-expect-error the account is required
    bankAccounts.unlink('cus_1');
    // @ts-expect-error the account is required
    bankAccounts.getUpdateWidgetUrl('cus_1');
    // @ts-expect-error the card is required
    cards.unlink('cus_1');
    // @ts-expect-error the wallet is required
    wallets.delete();
    // @ts-expect-error `message` is required
    const missing: SyncBankAccountsResponse = {};
    return [message, url, nothing, none, missing];
  };
  expect(check).toBeFunction();
});
