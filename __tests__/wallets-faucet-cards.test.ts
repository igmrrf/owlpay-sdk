// Requests go through the real OwlPayClient with `fetch` replaced, so the assertions see the JSON that is sent.
// The @ts-expect-error lines are checked by `tsc --noEmit`.
import { describe, test, expect, mock, afterEach } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { createOwlPaySDK } from '../src/index.ts';
import type {
  ClaimFaucetRequest,
  ClaimFaucetResponse,
  FaucetResponse,
  Paginated,
  PaginatedResponse,
  UpdateWalletRequest,
  Wallet,
} from '../src/index.ts';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

interface Sent {
  method: string;
  url: URL;
  body: unknown;
  idempotencyKey: string | null;
}

/** Answer request N with `replies[N]` and record what was sent. */
function stubFetch(...replies: unknown[]): Sent[] {
  const sent: Sent[] = [];
  globalThis.fetch = mock(async (url: string, init: RequestInit) => {
    sent.push({
      method: init.method!,
      url: new URL(url),
      body: init.body ? JSON.parse(init.body as string) : null,
      idempotencyKey: new Headers(init.headers).get('X-Idempotency-Key'),
    });
    if (sent.length > replies.length) throw new Error(`unexpected request ${sent.length}`);
    return new Response(JSON.stringify(replies[sent.length - 1]), {
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;
  return sent;
}

const sdk = (environment: 'sandbox' | 'production' = 'sandbox') =>
  createOwlPaySDK('test-key', environment, { maxRetries: 0 });

function wallet(uuid: string): Wallet {
  return {
    uuid,
    chain: 'ethereum',
    address: '0xabc',
    memo: null,
    description: null,
    application_reference_id: null,
    meta_data: null,
    created_at: '2026-10-05T04:55:23+00:00',
  };
}

function walletPage(uuids: string[], current: number, last: number): Paginated<Wallet> {
  const url = (page: number) => `https://harbor-sandbox.owlpay.com/api/v1/wallets?page=${page}`;
  return {
    data: uuids.map(wallet),
    links: {
      first: url(1),
      last: url(last),
      prev: current > 1 ? url(current - 1) : null,
      next: current < last ? url(current + 1) : null,
    },
    meta: { current_page: current, from: 1, to: uuids.length, per_page: 2, path: url(1), last_page: last, total: 3 },
  };
}

describe('wallets.update()', () => {
  const cases: [string, UpdateWalletRequest, unknown][] = [
    ['both fields', { application_reference_id: 'ref-1', description: 'd' }, { application_reference_id: 'ref-1', description: 'd' }],
    ['only the field passed', { application_reference_id: 'ref-1' }, { application_reference_id: 'ref-1' }],
    ['null as null', { application_reference_id: null, description: null }, { application_reference_id: null, description: null }],
    ['an empty string', { description: '' }, { description: '' }],
    ['no undefined field', { application_reference_id: undefined, description: 'd' }, { description: 'd' }],
    ['no meta_data next to other fields', { description: 'd', meta_data: { env: 'test' } }, { description: 'd' }],
    ['no meta_data on its own', { meta_data: { env: 'test' } }, {}],
  ];

  test.each(cases)('sends %s', async (_name, data, expected) => {
    const sent = stubFetch({ data: wallet('w1') });
    const input = structuredClone(data);

    const res = await sdk().wallets.update('w 1', data, 'key-1');

    expect(sent).toHaveLength(1);
    expect(sent[0]!.method).toBe('PATCH');
    expect(sent[0]!.url.pathname).toBe('/api/v1/wallets/w%201');
    expect(sent[0]!.body).toStrictEqual(expected);
    expect(sent[0]!.idempotencyKey).toBe('key-1');
    expect(res.data.uuid).toBe('w1');
    expect(data).toEqual(input);
  });

  test('sends only the two fields when given a whole wallet', async () => {
    const sent = stubFetch({ data: wallet('w1') });
    await sdk().wallets.update('w1', { ...wallet('w1'), meta_data: { env: 'test' } });
    expect(sent[0]!.body).toStrictEqual({ application_reference_id: null, description: null });
  });
});

describe('wallets.list() / iterate() / listAll()', () => {
  test('list() returns links and meta, and takes strings and numbers', async () => {
    const page = walletPage(['w1'], 2, 2);
    const sent = stubFetch(page, page, page);

    const res = await sdk().wallets.list({ page: '2', per_page: '20' });
    await sdk().wallets.list({ page: 2, per_page: 20 });
    await sdk().wallets.list();

    expect(res).toEqual(page);
    expect(res.meta.last_page).toBe(2);
    expect(sent.map((s) => s.url.search)).toEqual(['?page=2&per_page=20', '?page=2&per_page=20', '']);
  });

  test('listAll() walks two pages and keeps per_page', async () => {
    const sent = stubFetch(walletPage(['w1', 'w2'], 1, 2), walletPage(['w3'], 2, 2));

    const all = await sdk().wallets.listAll({ per_page: '2' });

    expect(all.map((w) => w.uuid)).toEqual(['w1', 'w2', 'w3']);
    expect(sent.map((s) => s.url.pathname)).toEqual(['/api/v1/wallets', '/api/v1/wallets']);
    expect(sent.map((s) => [s.url.searchParams.get('page'), s.url.searchParams.get('per_page')])).toEqual([
      ['1', '2'],
      ['2', '2'],
    ]);
  });

  test('iterate() starts at a string page and only fetches what is consumed', async () => {
    const sent = stubFetch(walletPage(['w3'], 2, 3));
    for await (const w of sdk().wallets.iterate({ page: '2' })) {
      expect(w.uuid).toBe('w3');
      break;
    }
    expect(sent.map((s) => s.url.searchParams.get('page'))).toEqual(['2']);
  });

  test('a malformed page ends the walk without an error', async () => {
    const sent = stubFetch(walletPage(['w1', 'w2'], 1, 3), { data: null });
    expect((await sdk().wallets.listAll()).map((w) => w.uuid)).toEqual(['w1', 'w2']);
    expect(sent).toHaveLength(2);
  });
});

describe('faucet', () => {
  const claimResponse: ClaimFaucetResponse = {
    chain: 'ethereum',
    currency: 'USDT',
    address: '0xabc',
    amount: '100.00',
    daily_used: '100.00',
    daily_remaining: '400.00',
    daily_limit: '500.00',
    reference_id: '0x8d97',
  };

  test('claim() posts the request and returns the top-level fields', async () => {
    const sent = stubFetch(claimResponse);
    const req: ClaimFaucetRequest = {
      currency: 'USDT',
      chain: 'ethereum',
      address: '0xabc',
      amount: '100.00',
      address_tag: 'memo-1',
    };

    const res = await sdk().faucet.claim(req, 'claim-key');

    expect(sent).toHaveLength(1);
    expect(sent[0]!.method).toBe('POST');
    expect(sent[0]!.url.pathname).toBe('/api/v1/applications/faucet');
    expect(sent[0]!.body).toStrictEqual({ ...req });
    expect(sent[0]!.idempotencyKey).toBe('claim-key');
    expect(res).toEqual(claimResponse);
    expect(res.reference_id).toBe('0x8d97');
  });

  test('claimUsdc() returns the top-level fields', async () => {
    const response: FaucetResponse = {
      chain: 'stellar',
      address: 'GABC',
      amount: '1.00',
      daily_used: '1.00',
      daily_remaining: '499.00',
      daily_limit: '500.00',
      circle_payout_id: 'payout_1',
    };
    const sent = stubFetch(response);

    const res = await sdk().faucet.claimUsdc({ chain: 'stellar', address: 'GABC', amount: '1.00', address_tag: 'm' });

    expect(sent[0]!.url.pathname).toBe('/api/v1/applications/faucet/usdc');
    expect(sent[0]!.body).toStrictEqual({ chain: 'stellar', address: 'GABC', amount: '1.00', address_tag: 'm' });
    expect(res.circle_payout_id).toBe('payout_1');
  });

  test('both throw in production without sending a request', () => {
    const sent = stubFetch();
    const { faucet } = sdk('production');
    const req = { chain: 'ethereum', address: '0xabc', amount: '1.00' };
    expect(() => faucet.claim({ currency: 'USDC', ...req })).toThrow('sandbox');
    expect(() => faucet.claimUsdc(req)).toThrow('sandbox');
    expect(sent).toHaveLength(0);
  });
});

describe('cards.get()', () => {
  test('still works', async () => {
    const sent = stubFetch({ data: { uuid: 'card_1' } });
    const { data } = await sdk().cards.get('cus_1', 'card_1');
    expect(data.uuid).toBe('card_1');
    expect([sent[0]!.method, sent[0]!.url.pathname]).toEqual(['GET', '/api/v1/customers/cus_1/cards/card_1']);
  });
});

describe('deprecations', () => {
  function deprecatedMembers(path: string): string[] {
    const text = readFileSync(join(__dirname, path), 'utf8');
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
    const found: string[] = [];
    const visit = (node: ts.Node, owner: string) => {
      if (ts.isClassDeclaration(node) || ts.isInterfaceDeclaration(node)) owner = node.name!.text;
      if ((ts.isMethodDeclaration(node) || ts.isPropertySignature(node)) && ts.getJSDocDeprecatedTag(node)) {
        found.push(`${owner}.${node.name.getText()}`);
      }
      ts.forEachChild(node, (child) => visit(child, owner));
    };
    visit(source, '');
    return found;
  }

  test('cards.get, faucet.claimUsdc and meta_data on wallet update are marked', () => {
    expect(deprecatedMembers('../src/services/cards.service.ts')).toEqual(['CardsService.get']);
    expect(deprecatedMembers('../src/services/faucet.service.ts')).toEqual(['FaucetService.claimUsdc']);
    expect(deprecatedMembers('../src/types.ts')).toContain('UpdateWalletRequest.meta_data');
  });
});

describe('types', () => {
  test('Paginated<T> is assignable to PaginatedResponse<T>', () => {
    const widen = <T>(page: Paginated<T>): PaginatedResponse<T> => page;
    const simple: Paginated<number> = {
      data: [1],
      links: { first: null, prev: null, next: null },
      meta: { current_page: 1, from: 1, to: 1, per_page: 15 },
    };
    expect(widen(simple)).toBe(simple);
    // @ts-expect-error the item type still has to match
    const wrong: PaginatedResponse<string> = simple;
    expect(wrong).toBeDefined();
  });

  test('wrong faucet and wallet shapes are rejected', () => {
    // @ts-expect-error currency is required
    const a: ClaimFaucetRequest = { chain: 'ethereum', address: '0x', amount: '1' };
    // @ts-expect-error currency is USDC or USDT
    const b: ClaimFaucetRequest = { currency: 'DAI', chain: 'ethereum', address: '0x', amount: '1' };
    // @ts-expect-error amount is a string
    const c: ClaimFaucetRequest = { currency: 'USDC', chain: 'ethereum', address: '0x', amount: 1 };
    // @ts-expect-error not a wallet update field
    const d: UpdateWalletRequest = { chain: 'ethereum' };
    // Never called: only the types matter.
    const reads = async () => {
      // @ts-expect-error there is no `data` wrapper
      (await sdk().faucet.claimUsdc({ chain: 'ethereum', address: '0x', amount: '1' })).data;
      // @ts-expect-error there is no `data` wrapper
      (await sdk().faucet.claim({ currency: 'USDC', chain: 'ethereum', address: '0x', amount: '1' })).data;
    };
    expect([a, b, c, d, reads]).toHaveLength(5);
  });
});
