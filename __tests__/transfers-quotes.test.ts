// Runtime tests use the real client over a mocked fetch. The type-level tests are checked by `tsc --noEmit`, including
// the lines marked @ts-expect-error; bun runs their trivial assertions.
import { describe, test, expect, mock, afterEach } from 'bun:test';
import { createOwlPaySDK } from '../src/index.ts';
import type {
  CommissionConfig,
  CreateTransferRequest,
  CustomerLimits,
  ListTransfersParams,
  Paginated,
  PaymentMethod,
  SettlementTimeUnit,
  QuoteFee,
  QuoteItem,
  QuoteRequest,
  QuoteRequirements,
  Transfer,
} from '../src/index.ts';

const originalFetch = globalThis.fetch;

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const assertType = <T extends true>(value: T = true as T) => value;

/** Serve `total` pages with one transfer each (`t1`, `t2`, ...) and record the requests. */
function serveTransferPages(total: number) {
  const urls: URL[] = [];
  globalThis.fetch = mock(async (input: RequestInfo | URL) => {
    const url = new URL(input.toString());
    urls.push(url);
    const page = Number(url.searchParams.get('page') ?? '1');
    const link = (n: number) => `${url.origin}${url.pathname}?page=${n}`;
    return Response.json({
      data: page <= total ? [{ uuid: `t${page}`, object: 'transfer' }] : [],
      links: {
        first: link(1),
        last: link(total),
        prev: page > 1 ? link(page - 1) : null,
        next: page < total ? link(page + 1) : null,
      },
      meta: { current_page: page, from: page, to: page, last_page: total, per_page: 1, total, path: url.pathname },
    });
  }) as unknown as typeof fetch;
  return urls;
}

/** Answer every request with `body` and record the sent requests. */
function serveJson(body: unknown) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  globalThis.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: input.toString(), init });
    return Response.json(body);
  }) as unknown as typeof fetch;
  return calls;
}

// ─── Documented examples ──────────────────────────────────────────────────────

const offRampRequirements = {
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "additionalProperties": false,
  "required": [
    "quote_id",
    "source",
    "destination",
    "on_behalf_of",
    "application_transfer_uuid"
  ],
  "properties": {
    "on_behalf_of": {
      "type": "string"
    },
    "quote_id": {
      "type": "string"
    },
    "application_transfer_uuid": {
      "type": "string"
    },
    "source": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "payment_instrument"
      ],
      "properties": {
        "payment_instrument": {
          "type": "object",
          "additionalProperties": false,
          "properties": {
            "address": {
              "type": "string"
            }
          },
          "required": [
            "address"
          ]
        }
      }
    },
    "destination": {
      "type": "object",
      "additionalProperties": false,
      "required": [
        "beneficiary_info",
        "payout_instrument"
      ],
      "properties": {
        "beneficiary_info": {
          "type": "object",
          "additionalProperties": false,
          "properties": {
            "beneficiary_name": {
              "type": "string",
              "title": "Recipient Full Name",
              "maxLength": 140
            },
            "beneficiary_address": {
              "type": "object",
              "additionalProperties": false,
              "properties": {
                "street": {
                  "type": "string",
                  "maxLength": 200
                },
                "city": {
                  "type": "string",
                  "maxLength": 80
                },
                "state_province": {
                  "type": "string",
                  "maxLength": 80
                },
                "postal_code": {
                  "type": "string",
                  "maxLength": 20
                },
                "country": {
                  "type": "string",
                  "minLength": 2,
                  "maxLength": 2
                }
              },
              "required": [
                "street",
                "city",
                "country"
              ]
            },
            "beneficiary_dob": {
              "type": "string",
              "title": "Recipient Date of Birth"
            },
            "beneficiary_id_doc_number": {
              "type": "string",
              "title": "Recipient ID Number",
              "maxLength": 80
            }
          },
          "required": [
            "beneficiary_dob",
            "beneficiary_name",
            "beneficiary_id_doc_number",
            "beneficiary_address"
          ]
        },
        "payout_instrument": {
          "type": "object",
          "additionalProperties": false,
          "properties": {
            "account_holder_name": {
              "type": "string",
              "title": "Account Holder Name",
              "maxLength": 140
            },
            "bank_name": {
              "type": "string",
              "title": "Bank Name",
              "maxLength": 140
            },
            "account_number": {
              "type": "string",
              "title": "Account Number",
              "maxLength": 34
            },
            "swift_code": {
              "type": "string",
              "title": "SWIFT/BIC",
              "pattern": "^[A-Z]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$"
            }
          },
          "required": [
            "account_holder_name",
            "bank_name",
            "account_number",
            "swift_code"
          ]
        },
        "transfer_purpose": {
          "type": "string",
          "enum": [
            "TRANSFER_TO_OWN_ACCOUNT",
            "FAMILY_MAINTENANCE",
            "EDUCATION",
            "MEDICAL_TREATMENT",
            "HOTEL",
            "TRAVEL",
            "REPAYMENT_OF_LOANS",
            "TAX_PAYMENT",
            "PURCHASE_PROPERTY",
            "PROPERTY_RENTAL",
            "INSURANCE_PREMIUM",
            "PRODUCT_INDEMNITY_INSURANCE",
            "INSURANCE_CLAIMS",
            "MUTUAL_FUND_INVESTMENT",
            "INVESTMENT_SHARES",
            "DONATIONS",
            "SALARY",
            "INFO_SERVICE",
            "ADVERTISING",
            "ROYALTY_FEES",
            "BROKER_FEES",
            "ADVISOR_FEES",
            "REPRESENTATIVE_EXPENSES",
            "CONSTRUCTION",
            "TRANSPORTATION",
            "EXPORTED_GOODS",
            "DELIVERY_FEES",
            "GENERAL_GOODS_OFFLINE"
          ]
        },
        "is_self_transfer": {
          "type": "boolean"
        }
      }
    },
    "refund_address": {
      "type": "string",
      "description": "Optional blockchain address to refund to if this off-ramp or on-chain (swap) transfer later fails. When set, it pre-fills the refund address but never triggers an automatic refund by itself."
    }
  },
  "title": "HK_WIRE",
  "$comment": "{\"bank_title\":\"HK_WIRE\",\"mapping_version\":1}"
} satisfies QuoteRequirements;

const quoteExamples = {
  onRamp: {
    source: { country: 'US', asset: 'USD', amount: 100, type: 'individual' },
    destination: { country: 'US', chain: 'ethereum', asset: 'USDC', type: 'individual' },
    commission: { percentage: 1.05, amount: 1 },
    on_behalf_of: 'cus_1',
  },
  offRamp: {
    source: {
      country: 'US',
      chain: 'ethereum',
      asset: 'USDC',
      type: 'individual',
      funding: 'wallet',
      payment_instrument: { address: '0xabc' },
    },
    destination: { country: 'HK', asset: 'USD', amount: 100, type: 'individual' },
    on_behalf_of: 'cus_1',
    gas_fee_payer: 'owlpay',
    gas_fee_pricing: 'dynamic',
  },
  offRampFromBalance: {
    source: { country: 'US', asset: 'USDC', amount: 100, type: 'business', funding: 'balance' },
    destination: { country: 'HK', asset: 'USD', type: 'business' },
  },
  swap: {
    source: { country: 'US', chain: 'ethereum', asset: 'USDC', amount: 500, type: 'business' },
    destination: { country: 'US', chain: 'solana', asset: 'USDC', type: 'business' },
    gas_fee_payer: 'wallet_owner',
  },
  paymentIntent: {
    source: { country: 'US', chain: 'polygon', asset: 'USDC', amount: 10, type: 'individual' },
    destination: { country: 'US', asset: 'USD', type: 'business' },
    on_behalf_of: 'cus_1',
    extensions: { product_tag: 'payment_intent', payment_intent_id: 'pi_1' },
  },
  explicitNulls: {
    source: { asset: 'USDC', amount: 10, funding: null, payment_instrument: { address: null } },
    destination: { asset: 'USD' },
    on_behalf_of: null,
    gas_fee_pricing: null,
    extensions: null,
  },
} satisfies Record<string, QuoteRequest>;

const ids = { quote_id: 'quote_1', on_behalf_of: 'cus_1', application_transfer_uuid: 'app-1' };

const transferExamples = {
  onRamp: {
    ...ids,
    destination: {
      beneficiary_receiving_wallet_type: 'example-type',
      beneficiary_institution_name: 'Example Exchange',
      payout_instrument: { address: '0xabc', address_memo: null },
      is_self_transfer: true,
      transfer_purpose: 'TRANSFER_TO_OWN_ACCOUNT',
    },
  },
  offRamp: {
    ...ids,
    source: { payment_instrument: { address: '0xabc' } },
    destination: {
      beneficiary_info: {
        beneficiary_name: 'Chan Tai Man',
        beneficiary_dob: '1990-01-01',
        beneficiary_id_doc_number: 'A1234567',
        beneficiary_address: { street: '1 Example Road', city: 'Hong Kong', country: 'HK' },
      },
      payout_instrument: {
        account_holder_name: 'CHAN TAI MAN',
        bank_name: 'Example Bank',
        account_number: '123456789012',
        swift_code: 'HSBCHKHH',
      },
      transfer_purpose: 'SALARY',
      is_self_transfer: false,
    },
    refund_address: '0xabc',
    recipient_id: 'rec_1',
    compliance_document_ids: ['doc_1', 'doc_2'],
    card_binding: { success_url: 'https://example.com/ok', failure_url: 'https://example.com/failed' },
  },
  offRampWithoutCity: {
    ...ids,
    source: { payment_instrument: { wallet_uuid: 'wlt_1' } },
    destination: {
      beneficiary_info: {
        beneficiary_name: 'Ana Example',
        beneficiary_dob: '1990-01-01',
        beneficiary_id_doc_number: 'X1',
        beneficiary_address: { street: 'Calle 1', country: 'MX' },
      },
      payment_reference: 'Invoice 1234',
    },
  },
  swap: {
    ...ids,
    source: { payment_instrument: { address: '0xabc' } },
    destination: { payout_instrument: { address: 'So1abc' } },
    refund_address: '0xabc',
  },
} satisfies Record<string, CreateTransferRequest>;

// ─── Runtime ──────────────────────────────────────────────────────────────────

describe('transfers.list / iterate / listAll', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('listAll sends application_transfer_uuid with every page request', async () => {
    const urls = serveTransferPages(3);

    const all = await createOwlPaySDK('k').transfers.listAll({ application_transfer_uuid: 'app-1' });

    expect(all.map((t) => t.uuid)).toEqual(['t1', 't2', 't3']);
    expect(urls.map((u) => u.pathname)).toEqual(Array(3).fill('/api/v2/transfers'));
    expect(urls.map((u) => Object.fromEntries(u.searchParams))).toEqual([
      { application_transfer_uuid: 'app-1', page: '1' },
      { application_transfer_uuid: 'app-1', page: '2' },
      { application_transfer_uuid: 'app-1', page: '3' },
    ]);
  });

  test('listAll returns an empty array when nothing matches', async () => {
    const urls = serveTransferPages(0);

    expect(await createOwlPaySDK('k').transfers.listAll({ application_transfer_uuid: 'none' })).toEqual([]);
    expect(urls.length).toBe(1);
  });

  test('list sends every filter, drops undefined, and returns links and meta', async () => {
    const urls = serveTransferPages(4);

    const page = await createOwlPaySDK('k').transfers.list({
      status: 'completed',
      type: 'off-ramp',
      created_from: '2026-01-01',
      created_to: '2026-01-31',
      application_transfer_uuid: undefined,
      on_behalf_of: 'cus_1',
      page: 2,
    });

    expect(Object.fromEntries(urls[0]!.searchParams)).toEqual({
      status: 'completed',
      type: 'off-ramp',
      created_from: '2026-01-01',
      created_to: '2026-01-31',
      on_behalf_of: 'cus_1',
      page: '2',
    });
    expect(page.data.map((t) => t.uuid)).toEqual(['t2']);
    expect(page.links.next).toEndWith('?page=3');
    expect(page.meta.last_page).toBe(4);
  });

  test('list without params, or with only undefined params, sends no query string', async () => {
    const urls = serveTransferPages(1);
    const { transfers } = createOwlPaySDK('k');

    await transfers.list();
    await transfers.list({ page: undefined });
    expect(urls.map((u) => u.search)).toEqual(['', '']);
  });

  test('string params are sent as before', async () => {
    const urls = serveTransferPages(1);
    const legacy: Record<string, string> = { status: 'completed', page: '1', per_page: '10' };

    await createOwlPaySDK('k').transfers.list(legacy);
    expect(Object.fromEntries(urls[0]!.searchParams)).toEqual(legacy);
  });

  test('iterate starts at params.page and fetches pages on demand', async () => {
    const urls = serveTransferPages(5);

    for await (const transfer of createOwlPaySDK('k').transfers.iterate({ page: 2 })) {
      if (transfer.uuid === 't3') break;
    }
    expect(urls.map((u) => u.searchParams.get('page'))).toEqual(['2', '3']);
  });

  test('listAll rejects when a later page fails', async () => {
    serveTransferPages(3);
    const ok = globalThis.fetch;
    globalThis.fetch = mock(async (input: RequestInfo | URL) =>
      input.toString().includes('page=2')
        ? Response.json({ message: 'nope', code: 2005 }, { status: 422 })
        : ok(input as string),
    ) as unknown as typeof fetch;

    await expect(createOwlPaySDK('k').transfers.listAll()).rejects.toMatchObject({ status: 422, code: 2005 });
  });
});

describe('request bodies', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('quotes.create sends the documented examples unchanged, with numeric amounts', async () => {
    const calls = serveJson({ data: [] });
    const { quotes } = createOwlPaySDK('k');

    for (const example of Object.values(quoteExamples)) await quotes.create(example);

    const bodies = calls.map((c) => JSON.parse(c.init!.body as string));
    expect<unknown>(bodies).toEqual(Object.values(quoteExamples));
    expect(typeof bodies[0].source.amount).toBe('number');
  });

  test('transfers.create sends the documented examples unchanged', async () => {
    const calls = serveJson({ data: {} });
    const { transfers } = createOwlPaySDK('k');

    for (const example of Object.values(transferExamples)) await transfers.create(example);

    expect<unknown>(calls.map((c) => JSON.parse(c.init!.body as string))).toEqual(Object.values(transferExamples));
  });
});

describe('quotes.getRequirements', () => {
  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  test('returns the bare schema, which can be read without casts', async () => {
    serveJson(offRampRequirements);

    const schema = await createOwlPaySDK('k').quotes.getRequirements('quote_1');

    expect<unknown>(schema).toEqual(offRampRequirements);
    expect(schema.title).toBe('HK_WIRE');
    expect(schema.required).toContain('destination');
    const destination = schema.properties?.destination?.properties ?? {};
    expect('payment_reference' in destination).toBe(false);
    expect(destination.beneficiary_info?.properties?.beneficiary_name?.maxLength).toBe(140);
    expect(JSON.parse(schema.$comment!)).toEqual({ bank_title: 'HK_WIRE', mapping_version: 1 });
  });
});

// ─── Type level ───────────────────────────────────────────────────────────────

describe('QuoteRequirements (type level)', () => {
  test('is still usable as Record<string, unknown> and indexable by any string', () => {
    const schema: QuoteRequirements = offRampRequirements;
    const record: Record<string, unknown> = schema;
    const key: string = 'x-custom';
    const value: unknown = schema[key];
    assertType<Equal<(typeof schema)['additionalProperties'], unknown>>();
    expect([record.title, value]).toEqual(['HK_WIRE', undefined]);
  });

  test('accepts nullable types and combined rules', () => {
    const schema: QuoteRequirements = {
      title: 'MX_SPEI',
      properties: {
        source: {
          properties: { payment_instrument: { oneOf: [{ required: ['address'] }, { required: ['wallet_uuid'] }] } },
        },
        destination: { type: ['string', 'null'], allOf: [{ if: {}, then: {} }] },
      },
    };
    // @ts-expect-error required lists field names
    const bad: QuoteRequirements = { required: true };
    expect([schema, bad].length).toBe(2);
  });
});

describe('QuoteRequest and CreateTransferRequest (type level)', () => {
  test('rejects wrong quote fields', () => {
    const base = { source: { asset: 'USDC' }, destination: { asset: 'USD' } };
    // @ts-expect-error request amounts are numbers
    const a: QuoteRequest = { ...base, source: { asset: 'USDC', amount: '100' } };
    // @ts-expect-error unknown funding source
    const b: QuoteRequest = { ...base, source: { asset: 'USDC', funding: 'card' } };
    // @ts-expect-error unknown gas fee payer
    const c: QuoteRequest = { ...base, gas_fee_payer: 'customer' };
    // @ts-expect-error unknown gas fee pricing
    const d: QuoteRequest = { ...base, gas_fee_pricing: 'fixed' };
    // @ts-expect-error payment_intent_id is required with the product tag
    const e: QuoteRequest = { ...base, extensions: { product_tag: 'payment_intent' } };
    expect([a, b, c, d, e].length).toBe(5);
  });

  test('rejects wrong transfer fields', () => {
    // @ts-expect-error failure_url is required
    const a: CreateTransferRequest = { ...ids, card_binding: { success_url: 'https://example.com' } };
    // @ts-expect-error compliance_document_ids is a list
    const b: CreateTransferRequest = { ...ids, compliance_document_ids: 'doc_1' };
    // @ts-expect-error wallet_uuid is a string
    const c: CreateTransferRequest = { ...ids, source: { payment_instrument: { wallet_uuid: 1 } } };
    expect([a, b, c].length).toBe(3);
  });
});

describe('transfers.list (type level)', () => {
  test('typed params, string records and inline string literals all compile', () => {
    const { transfers } = createOwlPaySDK('k');
    const record: Record<string, string> = { status: 'completed' };
    const maybe = undefined as Record<string, string> | undefined;
    const typed: ListTransfersParams = { status: 'completed', page: 2 };
    // Type-only: wrapped in functions so nothing is fetched.
    const calls = [
      () => transfers.list(record),
      () => transfers.list(maybe),
      () => transfers.list(typed),
      () => transfers.list({ page: '1', per_page: '10' }),
    ];
    assertType<Equal<ReturnType<(typeof calls)[number]>, Promise<Paginated<Transfer>>>>();
    expect(calls.length).toBe(4);
  });

  test('rejects per_page, unknown types and non-string dates in ListTransfersParams', () => {
    // @ts-expect-error the page size is fixed
    const a: ListTransfersParams = { per_page: 10 };
    // @ts-expect-error unknown transfer type
    const b: ListTransfersParams = { type: 'onramp' };
    // @ts-expect-error dates are YYYY-MM-DD strings
    const c: ListTransfersParams = { created_from: new Date() };
    // @ts-expect-error iterate takes page as a number
    const d = () => createOwlPaySDK('k').transfers.iterate({ page: '1' });
    expect([a, b, c, d].length).toBe(4);
  });
});

describe('quote response (type level)', () => {
  test('accepts an on-chain quote with labelled fees, limits and new methods', () => {
    const limits: CustomerLimits = {
      per_transaction_limit: '0',
      daily_limit: '9999.00',
      weekly_limit: '0',
      monthly_limit: '0',
      daily_spent: '0',
      daily_remaining: '9999.00',
      weekly_spent: '0',
      weekly_remaining: '0',
      monthly_spent: '0',
      monthly_remaining: '0',
      current_remaining: '9999.00',
    };
    const fee: QuoteFee = {
      type: 'BLOCKCHAIN_NETWORK_FEE',
      label: 'Network fee',
      amount: '0.500000',
      currency: 'USDC',
      charge_from: 'source',
      payer: 'customer',
      is_deducted_from_amount: true,
    };
    const item: Pick<QuoteItem, 'routing_key' | 'payment_method' | 'payment_method_label' | 'fees' | 'customer_limits'> = {
      routing_key: 'route',
      payment_method: 'DOMESTIC_WIRE',
      payment_method_label: 'Domestic wire',
      fees: [fee, { ...fee, type: 'FUTURE_FEE' }],
      customer_limits: limits,
    };
    const methods: PaymentMethod[] = ['ON_CHAIN', 'WIRE', 'ACH_PULL', 'DEBIT_CARD', 'RTP', 'SPEI', 'FUTURE_METHOD'];
    expect([item.fees.length, methods.length]).toEqual([2, 7]);
  });

  test('a fiat payout quote can settle in minutes and leaves out the crypto fields', () => {
    // Trimmed from a live US to US response, 2026-07-31.
    const rtp: QuoteItem = {
      id: 'quote_rtp',
      payment_method: 'RTP',
      payment_method_label: 'Real-Time Payment (RTP)',
      routing_key: 'rtk_1',
      chain: 'ethereum',
      source_country: 'US',
      destination_country: 'US',
      source_amount: '100.000000',
      source_currency: 'USDC',
      destination_amount: '100.00',
      destination_currency: 'USD',
      exchange_rate: '1.00',
      exchange_pair: 'USDC/USD',
      fiat_settlement_time_min: 0,
      fiat_settlement_time_max: 5,
      fiat_settlement_time_unit: 'MINUTES',
      source_type: 'individual',
      destination_type: 'individual',
      quote_expire_date: '2026-07-31T18:00:00Z',
      crypto_funds_settlement_expire_date: null,
      fees: [],
      created_at: '2026-07-31T17:49:00Z',
      updated_at: '2026-07-31T17:49:00Z',
    };
    const fedwire: QuoteItem = { ...rtp, payment_method: 'FEDWIRE', fiat_settlement_time_unit: 'DAYS' };
    const onChain: QuoteItem = {
      ...rtp,
      payment_method: 'ON_CHAIN',
      destination_chain: 'ethereum',
      crypto_settlement_time_min: 1,
      crypto_settlement_time_max: 5,
      crypto_settlement_time_unit: 'MINUTES',
      fiat_settlement_time_min: null,
      fiat_settlement_time_max: null,
      fiat_settlement_time_unit: null,
    };
    assertType<Equal<QuoteItem['fiat_settlement_time_unit'], SettlementTimeUnit | null>>();
    assertType<Equal<QuoteItem['destination_chain'], string | null | undefined>>();
    assertType<Equal<QuoteItem['crypto_settlement_time_unit'], SettlementTimeUnit | null | undefined>>();
    expect([rtp, fedwire, onChain].map((q) => q.fiat_settlement_time_unit)).toEqual(['MINUTES', 'DAYS', null]);
  });

  test('request amounts are numbers and response amounts are strings', () => {
    assertType<Equal<QuoteRequest['source']['amount'], number | undefined>>();
    assertType<Equal<QuoteRequest['destination']['amount'], number | undefined>>();
    assertType<Equal<CommissionConfig, { percentage: number; amount: number }>>();
    assertType<Equal<QuoteItem['source_amount'], string>>();
    assertType<Equal<QuoteItem['exchange_rate'], string>>();
    assertType<Equal<QuoteFee['amount'], string>>();
    assertType<Equal<Transfer['commission']['amount'], string>>();

    const input: CommissionConfig = { percentage: 1.05, amount: 1 };
    const quote: QuoteRequest = { source: { asset: 'USD' }, destination: { asset: 'USDC' }, commission: input };
    // @ts-expect-error a commission from a response is not a valid request commission
    const reused: QuoteRequest['commission'] = {} as Transfer['commission'];
    expect([quote, reused].length).toBe(2);
  });
});
