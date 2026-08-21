import { describe, expect, test } from 'bun:test';
import type { PaymentMethod, QuoteItem, QuoteResponse } from '../src/types.ts';

// These tests are primarily compile-time assertions: `bun run typecheck` fails
// if QuoteItem drifts from the live `POST /api/v2/transfers/quotes` response.
// Payloads below are trimmed captures from a real US->US response
// (source USDC on Ethereum, destination USD) taken 2026-07-31.

const rtpQuote: QuoteItem = {
  id: 'quote_mCZWRWHvskZcbwORQ4uEcLC4VxFpOTNuMsweYXVG',
  payment_method: 'RTP',
  payment_method_label: 'Real-Time Payment (RTP)',
  routing_key: 'rtk_o8ccd9b76d85a48d4',
  chain: 'ethereum',
  source_country: 'US',
  destination_country: 'US',
  source_amount: '100.000000',
  source_currency: 'USDC',
  destination_amount: '100.00',
  destination_currency: 'USD',
  exchange_rate: '1.00',
  exchange_pair: 'USDC/USD',
  // No destination_chain or crypto_settlement_time_* keys: a fiat payout omits
  // them entirely rather than returning null.
  fiat_settlement_time_min: 0,
  fiat_settlement_time_max: 5,
  fiat_settlement_time_unit: 'MINUTES',
  source_type: 'individual',
  destination_type: 'individual',
  quote_expire_date: '2026-07-31T18:00:00Z',
  crypto_funds_settlement_expire_date: null,
  fees: [
    {
      type: 'HARBOR_FEE',
      amount: '0.00',
      currency: 'USD',
      charge_from: 'source',
      payer: 'sender',
    },
  ],
  created_at: '2026-07-31T17:49:00Z',
  updated_at: '2026-07-31T17:49:00Z',
};

const fedwireQuote: QuoteItem = {
  ...rtpQuote,
  id: 'quote_fedwire',
  payment_method: 'FEDWIRE',
  payment_method_label: 'Fedwire',
  destination_amount: '79.99',
  fiat_settlement_time_min: 0,
  fiat_settlement_time_max: 1,
  fiat_settlement_time_unit: 'DAYS',
};

const onChainQuote: QuoteItem = {
  ...rtpQuote,
  id: 'quote_on_chain',
  payment_method: 'ON_CHAIN',
  payment_method_label: 'On-Chain Transfer',
  destination_currency: 'USDC',
  destination_chain: 'ethereum',
  crypto_settlement_time_min: 1,
  crypto_settlement_time_max: 5,
  crypto_settlement_time_unit: 'MINUTES',
  fiat_settlement_time_min: null,
  fiat_settlement_time_max: null,
  fiat_settlement_time_unit: null,
};

/** Every rail a `/quotes` response can select must be switchable without a cast. */
function railLabel(method: PaymentMethod): string {
  switch (method) {
    case 'RTP':
      return 'rtp';
    case 'FEDNOW':
      return 'fednow';
    case 'FEDWIRE':
      return 'fedwire';
    case 'DOMESTIC_WIRE':
      return 'domestic-wire';
    case 'WIRE':
      return 'international-wire';
    case 'ACH':
      return 'ach';
    case 'ACH_PULL':
      return 'ach-pull';
    case 'DEBIT_CARD':
      return 'debit-card';
    case 'ON_CHAIN':
      return 'on-chain';
    default: {
      // Exhaustiveness check: fails to compile if PaymentMethod gains a member.
      const unreachable: never = method;
      return unreachable;
    }
  }
}

describe('QuoteItem', () => {
  test('accepts a fiat quote that omits the crypto settlement fields', () => {
    expect(rtpQuote.payment_method_label).toBe('Real-Time Payment (RTP)');
    expect(rtpQuote.routing_key).toBe('rtk_o8ccd9b76d85a48d4');
    expect(rtpQuote.destination_chain).toBeUndefined();
    expect(rtpQuote.crypto_settlement_time_unit).toBeUndefined();
  });

  test('fiat settlement time is not restricted to DAYS', () => {
    expect(rtpQuote.fiat_settlement_time_unit).toBe('MINUTES');
    expect(fedwireQuote.fiat_settlement_time_unit).toBe('DAYS');
  });

  test('accepts an on-chain quote that populates the crypto settlement fields', () => {
    expect(onChainQuote.destination_chain).toBe('ethereum');
    expect(onChainQuote.crypto_settlement_time_unit).toBe('MINUTES');
  });

  test('every US rail returned by /quotes is a valid PaymentMethod', () => {
    const response: QuoteResponse = {
      data: [rtpQuote, fedwireQuote, onChainQuote],
    };
    expect(response.data.map((q) => railLabel(q.payment_method))).toEqual([
      'rtp',
      'fedwire',
      'on-chain',
    ]);
  });
});
