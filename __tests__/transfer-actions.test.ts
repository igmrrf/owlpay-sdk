// Requests go to a real local HTTP server, so the assertions see what is on the wire.
// Lines marked @ts-expect-error are checked by `tsc --noEmit`.
import { describe, test, expect, beforeAll, beforeEach, afterAll } from 'bun:test';
import { createServer } from 'node:http';
import type { IncomingHttpHeaders, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createOwlPaySDK, OwlPayAPIError, OwlPayRateLimitError } from '../src/index.ts';
import type {
  BroadcastGaslessRequest,
  BroadcastGaslessResponse,
  CancelledTransfer,
  GaslessAuthorization,
  GaslessSigningInstructions,
  OwlPaySDK,
  RfiQuestion,
  Transfer,
  TransferPayment,
  TransferRefund,
  TransferRefundStatus,
  TransferWebhookEvent,
} from '../src/index.ts';
import * as docs from './transfer-actions-fixtures.ts';

interface Received {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: string;
}

interface Reply {
  status: number;
  body: unknown;
  type?: string;
}

/** A PDF header followed by every byte value: none of it survives a text round trip. */
const PDF = new Uint8Array([...new TextEncoder().encode('%PDF-1.7\r\n'), ...Array(256).keys(), 0xff, 0xfe, 0xc3, 0x28]);

const AUTHORIZATION: GaslessAuthorization = {
  from: '0x1111111111111111111111111111111111111111',
  to: '0x5555555555555555555555555555555555555555',
  value: '10000000',
  validAfter: '0',
  validBefore: '1795600000',
  nonce: `0x${'c'.repeat(64)}`,
};
const EVM: BroadcastGaslessRequest = { chain: 'base', authorization: AUTHORIZATION, signature: '0xabc' };
const SOLANA: BroadcastGaslessRequest = { chain: 'solana', transaction: 'AQAB' };

const CONFLICT = { message: 'Still processing', code: 2004, error_type: 'general.idempotency_conflict' };

let server: Server;
let baseURL: string;
let received: Received[];
let replies: Reply[];
let sdk: OwlPaySDK;

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    received.push({ method: req.method!, url: req.url!, headers: req.headers, body: Buffer.concat(chunks).toString() });
    const reply = replies[received.length - 1] ?? { status: 418, body: { message: 'unexpected request' } };
    res.writeHead(reply.status, { 'Content-Type': reply.type ?? 'application/json', 'Retry-After': '0' });
    res.end(reply.body instanceof Uint8Array ? reply.body : JSON.stringify(reply.body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

function makeSDK(environment: 'sandbox' | 'production' = 'sandbox'): OwlPaySDK {
  const instance = createOwlPaySDK('test-key', environment, { maxRetries: 1 });
  Object.assign((instance.transfers as unknown as { client: object }).client, { baseURL });
  return instance;
}

beforeEach(() => {
  received = [];
  replies = [];
  sdk = makeSDK();
});

async function apiError(promise: Promise<unknown>): Promise<OwlPayAPIError> {
  const err = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(err).toBeInstanceOf(OwlPayAPIError);
  return err as OwlPayAPIError;
}

const keys = () => received.map(({ headers }) => headers['x-idempotency-key']);

describe('mutating methods', () => {
  type Call = (key?: string) => Promise<unknown>;
  const cases: [name: string, call: Call, path: string, body: unknown, status: number, reply: unknown][] = [
    ['cancel', (key) => sdk.transfers.cancel('t/1 a', key), '/api/v2/transfers/t%2F1%20a/cancel', undefined, 200, docs.cancelled],
    ['reissueCardBinding', (key) => sdk.transfers.reissueCardBinding('t/1 a', key), '/api/v2/transfers/t%2F1%20a/card-binding/reissue', undefined, 200, docs.reissued],
    ['broadcastGasless on EVM', (key) => sdk.transfers.broadcastGasless('t/1 a', EVM, key), '/api/v2/transfers/t%2F1%20a/gasless/broadcast', EVM, 200, docs.broadcasts[0]],
    ['broadcastGasless on Solana', (key) => sdk.transfers.broadcastGasless('t_1', SOLANA, key), '/api/v2/transfers/t_1/gasless/broadcast', SOLANA, 200, docs.broadcasts[0]],
    ['checkRtpSupport', (key) => sdk.transfers.checkRtpSupport('021000021', key), '/api/v2/transfers/rtp/check', { routing_number: '021000021' }, 200, docs.rtpSupport[0]],
    ['checkRtpSupport, not supported', (key) => sdk.transfers.checkRtpSupport('999999999', key), '/api/v2/transfers/rtp/check', { routing_number: '999999999' }, 200, docs.rtpSupport[1]],
    ['simulateSettled', (key) => sdk.transfers.simulateSettled('t/1 a', key), '/api/v1/transfers/t%2F1%20a/simulate-settled', undefined, 201, docs.settled],
  ];

  test.each(cases)('%s', async (_name, call, path, body, status, reply) => {
    replies = [{ status, body: reply }, { status, body: reply }];

    expect(await call('my-key')).toEqual(reply as object);
    await call();

    expect(received.map(({ method, url }) => [method, url])).toEqual([['POST', path], ['POST', path]]);
    expect(received[0]!.body).toBe(body === undefined ? '' : JSON.stringify(body));
    expect(received[0]!.headers['content-type']).toBe(body === undefined ? undefined : 'application/json');
    expect(keys()[0]).toBe('my-key');
    expect(keys()[1]).toMatch(/^[0-9a-f-]{36}$/);
  });
});

describe('reading methods', () => {
  const cases: [name: string, call: () => Promise<unknown>, url: string, reply: unknown][] = [
    ['listPayments, fiat', () => sdk.transfers.listPayments('t/1 a'), '/api/v2/transfers/t%2F1%20a/payments', docs.payments[0]],
    ['listPayments, crypto', () => sdk.transfers.listPayments('t_1'), '/api/v2/transfers/t_1/payments', docs.payments[1]],
    ['listRefunds', () => sdk.transfers.listRefunds('t/1 a'), '/api/v2/transfers/t%2F1%20a/refunds', docs.refunds],
    ['getGaslessSigningInstructions, EVM', () => sdk.transfers.getGaslessSigningInstructions('t/1 a'), '/api/v2/transfers/t%2F1%20a/gasless/signing_instructions', docs.signingInstructions[0]],
    ['getGaslessSigningInstructions, Solana', () => sdk.transfers.getGaslessSigningInstructions('t_1'), '/api/v2/transfers/t_1/gasless/signing_instructions', docs.signingInstructions[1]],
    ['getDepositSettings', () => sdk.transfers.getDepositSettings(), '/api/v2/transfers/deposit_settings', docs.depositSettings],
    ['getSupportedChains', () => sdk.transfers.getSupportedChains(), '/api/v2/transfers/supported_chains', docs.supportedChains],
    ['getTravelRule', () => sdk.transfers.getTravelRule(), '/api/v2/transfers/travel_rule', docs.travelRule],
  ];

  test.each(cases)('%s', async (_name, call, url, reply) => {
    replies = [{ status: 200, body: reply }];
    expect(await call()).toEqual(reply as object);
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ method: 'GET', url, body: '' });
    expect(keys()).toEqual([undefined]);
  });
});

describe('getPaymentConfirmation()', () => {
  test.each(['application/pdf', 'text/plain'])('returns the exact bytes of a %s response', async (type) => {
    replies = [{ status: 200, body: PDF, type }];
    const pdf = await sdk.transfers.getPaymentConfirmation('t/1 a');
    expect(pdf).toBeInstanceOf(Uint8Array);
    expect(pdf).toEqual(PDF);
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ method: 'GET', url: '/api/v2/transfers/t%2F1%20a/payment-confirmation', body: '' });
    expect(received[0]!.headers.accept).toBe('application/pdf, application/json');
  });
});

describe('documented errors', () => {
  const calls: Record<string, () => Promise<unknown>> = {
    cancel: () => sdk.transfers.cancel('t_1'),
    reissue: () => sdk.transfers.reissueCardBinding('t_1'),
    broadcast: () => sdk.transfers.broadcastGasless('t_1', EVM),
    payments: () => sdk.transfers.listPayments('t_1'),
    refunds: () => sdk.transfers.listRefunds('t_1'),
    pdf: () => sdk.transfers.getPaymentConfirmation('t_1'),
    signing: () => sdk.transfers.getGaslessSigningInstructions('t_1'),
  };

  test.each(docs.errors)('%s: a %i is thrown and not retried', async (name, status, body) => {
    replies = [{ status, body }];
    const err = await apiError(calls[name]!());
    expect(err).not.toBeInstanceOf(OwlPayRateLimitError);
    expect(err.message).toBe(body.message as string);
    expect(err.status).toBe(status);
    expect(err.code).toBe(body.code as number);
    expect(err.errorType).toBe(body.error_type as string);
    expect(err.body).toEqual(body);
    expect(received).toHaveLength(1);
  });
});

describe('broadcastGasless() with an unclear outcome', () => {
  test('a 202 is returned with its message, and is not sent again', async () => {
    replies = [{ status: 202, body: docs.broadcasts[1] }];
    const result = await sdk.transfers.broadcastGasless('t_1', EVM);
    expect(result).toEqual(docs.broadcasts[1]!);
    expect(received).toHaveLength(1);
  });

  test.each([202, 400])('code 2004 with a %i is retried with the same key and body', async (status) => {
    replies = [{ status, body: CONFLICT }, { status: 200, body: docs.broadcasts[0] }];
    expect(await sdk.transfers.broadcastGasless('t_1', EVM)).toEqual(docs.broadcasts[0]!);
    expect(received).toHaveLength(2);
    expect(keys()[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys()[1]).toBe(keys()[0]);
    expect(received[1]!.body).toBe(received[0]!.body);
  });

  test('code 2004 is thrown, never returned, when the retries run out', async () => {
    replies = [{ status: 202, body: CONFLICT }, { status: 202, body: CONFLICT }];
    expect(await apiError(sdk.transfers.broadcastGasless('t_1', EVM, 'my-key'))).toMatchObject({ status: 202, code: 2004 });
    expect(keys()).toEqual(['my-key', 'my-key']);
  });

  test('a request that cannot be sent as JSON is rejected without its values', async () => {
    const req = { ...EVM, authorization: { ...AUTHORIZATION, value: 987654321n } } as unknown as BroadcastGaslessRequest;
    const err = await sdk.transfers.broadcastGasless('t_1', req).then(
      () => undefined,
      (reason: unknown) => reason,
    );
    expect(err).toBeInstanceOf(TypeError);
    expect(String(err)).not.toMatch(/987654321|0x/);
    expect(received).toHaveLength(0);
  });
});

test('simulateSettled() throws in production before any request', () => {
  expect(() => makeSDK('production').transfers.simulateSettled('t_1')).toThrow(
    new Error('simulateSettled is only available in the sandbox environment'),
  );
  expect(received).toHaveLength(0);
});

describe('types', () => {
  type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
  const assertType = <T extends true>(value: T = true as T) => value;

  test('payments are told apart by type', () => {
    const trace = (payment: TransferPayment): string | null => {
      // @ts-expect-error crypto only
      void payment.tx_hash;
      // @ts-expect-error fiat only
      void payment.sender;
      if (payment.type === 'crypto') return payment.tx_hash;
      return payment.imad;
    };
    expect(docs.payments.map(({ data }) => trace(data[0]!))).toEqual(['20260101ABCDEFGH000001', '0xabc123def456']);
  });

  test('signing instructions are told apart by scheme, and their chain fits the broadcast request', () => {
    const broadcast = (instructions: GaslessSigningInstructions): BroadcastGaslessRequest => {
      // @ts-expect-error EVM only
      void instructions.eip3009;
      if (instructions.scheme === 'eip3009') {
        const { message } = instructions.eip3009;
        // @ts-expect-error the message has no `from`
        void message.from;
        return { chain: instructions.chain, authorization: { ...message, from: '0x1' }, signature: '0x2' };
      }
      return { chain: instructions.chain, transaction: instructions.svm.fee_payer };
    };
    const [evm, solana] = docs.signingInstructions.map(({ data }) => broadcast(data));
    expect(evm).toMatchObject({ chain: 'base', authorization: { from: '0x1', value: '10000000' }, signature: '0x2' });
    expect(solana).toEqual({ chain: 'solana', transaction: 'HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH' });
  });

  test('a broadcast request needs the fields of one chain family', () => {
    // @ts-expect-error chain is required
    const a: BroadcastGaslessRequest = { authorization: AUTHORIZATION, signature: '0x' };
    // @ts-expect-error signature is required
    const b: BroadcastGaslessRequest = { chain: 'base', authorization: AUTHORIZATION };
    // @ts-expect-error authorization is required
    const c: BroadcastGaslessRequest = { chain: 'base', signature: '0x' };
    // @ts-expect-error a transaction is for Solana
    const d: BroadcastGaslessRequest = { chain: 'base', transaction: 'AQAB' };
    // @ts-expect-error not both
    const e: BroadcastGaslessRequest = { chain: 'solana', authorization: AUTHORIZATION, signature: '0x', transaction: 'A' };
    // @ts-expect-error from is required
    const f: GaslessAuthorization = { to: '0x', value: '1', validAfter: '0', validBefore: '1', nonce: '0x' };
    // @ts-expect-error a decimal string, not a bigint
    const g: GaslessAuthorization = { ...AUTHORIZATION, value: 1n };
    expect([a, b, c, d, e, f, g]).toHaveLength(7);
  });

  test('only a broadcast without a message is sure to have a transaction hash', () => {
    const hash = (response: BroadcastGaslessResponse): string => {
      // @ts-expect-error can be null
      const unchecked: string = response.data.transaction_hash;
      return response.message === undefined ? response.data.transaction_hash : `unknown (${unchecked})`;
    };
    expect(docs.broadcasts.map(hash)).toEqual([docs.broadcasts[0]!.data.transaction_hash!, 'unknown (null)']);
  });

  test('a cancelled transfer has nullable payment details, so it is not a Transfer', () => {
    assertType<Equal<CancelledTransfer['status'], 'cancelled'>>();
    // @ts-expect-error authorized_at and tracking_number can be null, transaction_hash can be missing
    const transfer: Transfer = docs.cancelled.data;
    expect(transfer.receipt.transaction_hash).toBeUndefined();
  });

  test('refund values that Harbor adds later are accepted', () => {
    const refund: TransferRefund = { ...docs.refunds.data[0]!, status: 'new_status', refund_type: 'new_type' };
    const describeStatus = (status: TransferRefundStatus): string => {
      switch (status) {
        case 'pending':
        case 'in_process':
          return 'open';
        case 'completed':
        case 'failed':
        case 'cancelled':
          return 'final';
        default:
          // @ts-expect-error still a string here, not never
          status satisfies never;
          return 'unknown';
      }
    };
    expect([describeStatus(refund.status), describeStatus('completed')]).toEqual(['unknown', 'final']);
    // A misspelled value compiles, and a comparison does not narrow.
    expect(refund.status === 'complete' || refund.refund_type === 'ful').toBe(false);
    if (refund.status === 'new_status') {
      // @ts-expect-error still open
      const narrowed: 'new_status' = refund.status;
      expect(narrowed).toBe('new_status');
    }
  });

  test('a transfer and its webhook have the optional RFI fields', () => {
    assertType<Equal<Transfer['rfi_description'], string | null | undefined>>();
    assertType<Equal<Transfer['rfi_questions'], RfiQuestion[] | undefined>>();
    assertType<Equal<TransferWebhookEvent['rfi_questions'], RfiQuestion[] | undefined>>();
    // The example of the guide.
    const guide: Pick<Transfer, 'rfi_link' | 'rfi_description' | 'rfi_questions'> = {
      rfi_link: 'https://harbor-sandbox.owlpay.com/gocpnrfi',
      rfi_description: null,
      rfi_questions: [],
    };
    expect(guide.rfi_questions).toEqual([]);
  });
});
