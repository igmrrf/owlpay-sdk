// The example responses of the API reference. The type annotations are checked by `tsc --noEmit`.
import type {
  BroadcastGaslessResponse,
  CancelledTransfer,
  DepositSetting,
  GaslessSigningInstructions,
  JsonSchema,
  RtpSupport,
  SupportedChains,
  TransferPayment,
  TransferRefund,
} from '../src/index.ts';

export const cancelled: { data: CancelledTransfer } = {
  data: {
    uuid: 'transfer_n0zJzxgWDGaJMxkCKtZDG7dG2ZTFkmHktqxV8SQB',
    object: 'transfer',
    status: 'cancelled',
    sub_status: null,
    type: 'off-ramp',
    settlement_strategy: 'immediate',
    source_received: false,
    on_behalf_of: 'cus_9QMwIz1aLtIM9zzFUeqnqrl2mZRkjzmWeaszNbiS',
    source: {
      chain: 'arbitrum',
      payment_instrument: { chain: 'arbitrum', address: 'quote_Ju5B7pjJjyuoELcIraa2v0so2t311ELV6ZXglw1z' },
      asset: 'USDC',
      amount: '3419.09090900',
      authorized_at: null,
    },
    destination: {
      asset: 'USD',
      amount: '3000.00000000',
      payout_instrument: {
        bank_name: 'HSBC Hong Kong',
        swift_code: 'HSBCHKHH',
        account_number: '123456789',
        account_holder_name: 'CHAN TAI MAN',
      },
      is_self_transfer: false,
      transfer_purpose: 'SALARY',
    },
    application_transfer_uuid: 'APPLICATION_UUID_20251223_0009',
    transfer_instructions: {
      instruction_chain: 'arbitrum',
      instruction_address: '0x2222222222222222222222222222222222222222',
      instruction_memo: null,
    },
    commission: { percentage: '0', amount: '10.00' },
    fees: [
      {
        type: 'HARBOR_FEE',
        amount: '55.125628',
        currency: 'USDC',
        charge_from: 'OwlPay Harbor',
        payer: 'Wallet Service Provider',
      },
      {
        type: 'COMMISSION_FEE',
        amount: '10.000000',
        currency: 'USDC',
        charge_from: 'Wallet Service Provider',
        payer: 'customer',
      },
    ],
    receipt: {
      initial_asset: 'USDC',
      initial_amount: '3419.09090900',
      commission_fee: '10.00',
      harbor_fee: '55.13',
      final_asset: 'USD',
      final_amount: '3000.00000000',
      exchange_rate: '0.88000000',
      tracking_number: null,
      tracking_number_status: null,
    },
    meta_data: null,
    created_at: '2025-12-26T15:56:23+00:00',
    updated_at: '2025-12-26T15:56:24+00:00',
  },
};

export const reissued: { data: { card_binding_url: string } } = { data: { card_binding_url: 'https://card-binding.example.com/bind/card_abc123' } };

export const broadcasts: BroadcastGaslessResponse[] = [
  {
    data: {
      transfer_uuid: 'transfer_1234567890',
      chain: 'base',
      transaction_hash: '0xabababababababababababababababababababababababababababababababab',
    },
  },
  {
    data: { transfer_uuid: 'transfer_1234567890', chain: 'base', transaction_hash: null },
    message: 'The payment may already be on chain and its outcome is not known yet. Do not sign again; follow the transfer status.',
  },
];

export const settled: { message: string; data: null } = { message: 'The transfer status was updated successfully.', data: null };

export const payments: { data: TransferPayment[] }[] = [
  {
    data: [
      {
        id: 'pay_1234567890',
        type: 'fiat',
        payment_method: 'WIRE',
        payment_method_label: 'Wire Transfer',
        asset: 'USD',
        amount: '1000.00',
        sender: {
          name: 'John Doe',
          account_number: '1234567890',
          routing_number: '021214891',
          bank_name: 'Bank of America',
          bank_address: '123 Main St, New York, NY',
        },
        receiver: { name: 'Acme Inc.', account_number: '9801234567' },
        card: null,
        narrative: 'transfer_1234567890',
        rail_payment_id: 'rail_abc123',
        imad: '20260101ABCDEFGH000001',
        omad: null,
        ach_trace_number: null,
        created_at: '2026-09-09T07:40:00+00:00',
      },
    ],
  },
  {
    data: [
      {
        id: 'pay_1234567891',
        type: 'crypto',
        payment_method: 'ON_CHAIN',
        payment_method_label: 'On-chain Transfer',
        asset: 'USDC',
        amount: '1000.00',
        sender_address: '0x1234567890abcdef1234567890abcdef12345678',
        tx_hash: '0xabc123def456',
        created_at: '2026-09-09T07:40:00+00:00',
      },
    ],
  },
];

export const refunds: { data: TransferRefund[] } = {
  data: [
    {
      id: 1,
      transfer_id: 123,
      application_id: 45,
      refund_type: 'partial',
      status: 'completed',
      currency: 'USD',
      amount: '500.00',
      chain: null,
      address: null,
      bank_name: 'Bank of America',
      bank_address: '123 Main St, New York, NY',
      account_number: '1234567890',
      routing_number: '021214891',
      account_holder_name: 'John Doe',
      narrative: 'transfer_1234567890 refund',
      tracking_number: '20260101ABCDEFGH000001',
      omad: null,
      reversal_rail_payment_id: 'rail_abc123',
      reason: 'Customer requested cancellation',
      requested_at: '2026-09-08T00:00:00+00:00',
      processed_at: '2026-09-08T01:00:00+00:00',
      completed_at: '2026-09-09T00:00:00+00:00',
      created_at: '2026-09-08T00:00:00+00:00',
      updated_at: '2026-09-09T00:00:00+00:00',
    },
  ],
};

export const signingInstructions: { data: GaslessSigningInstructions }[] = [
  {
    data: {
      transfer_uuid: 'transfer_1234567890',
      chain: 'base',
      expires_at: '2026-11-25T10:20:00+00:00',
      scheme: 'eip3009',
      asset: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
      pay_to: '0x5555555555555555555555555555555555555555',
      amount: '10000000',
      eip3009: {
        domain: {
          name: 'USDC',
          version: '2',
          chainId: 84532,
          verifyingContract: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
        },
        types: {
          TransferWithAuthorization: [
            { name: 'from', type: 'address' },
            { name: 'to', type: 'address' },
            { name: 'value', type: 'uint256' },
            { name: 'validAfter', type: 'uint256' },
            { name: 'validBefore', type: 'uint256' },
            { name: 'nonce', type: 'bytes32' },
          ],
        },
        primary_type: 'TransferWithAuthorization',
        message: {
          to: '0x5555555555555555555555555555555555555555',
          value: '10000000',
          validAfter: '0',
          validBefore: '1795600000',
          nonce: '0xcccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc',
        },
      },
    },
  },
  {
    data: {
      transfer_uuid: 'transfer_1234567890',
      chain: 'solana',
      expires_at: '2026-11-25T10:20:00+00:00',
      scheme: 'svm_legacy_transaction',
      asset: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU',
      pay_to: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
      amount: '12345678',
      svm: {
        fee_payer: 'HN7cABqLq46Es1jh92dQQisAq662SmxELLLsHHe4YWrH',
        mint: '4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU',
        pay_to: '9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM',
        memo: '',
        amount: '12345678',
        decimals: 6,
        max_compute_units: 800000,
      },
    },
  },
];

export const depositSettings: { data: DepositSetting[] } = {
  data: [
    {
      source_currency: 'USD',
      destination_country: 'US',
      destination_currency: 'USDC',
      source_type: 'individual',
      destination_type: 'individual',
      source_amount: { currency: 'USD', min: 20, max: 10000 },
      destination_amount: { currency: 'USDC', min: 18, max: 9998 },
    },
    {
      source_currency: 'USD',
      destination_country: 'US',
      destination_currency: 'USDC',
      source_type: 'business',
      destination_type: 'individual',
      source_amount: { currency: 'USD', min: 20, max: 10000 },
      destination_amount: { currency: 'USDC', min: 18, max: 9998 },
    },
  ],
};

export const supportedChains: { data: SupportedChains } = {
  data: {
    withdraw: ['stellar', 'ethereum', 'avalanche', 'polygon', 'arbitrum', 'optimism', 'solana'],
    deposit: ['stellar', 'ethereum', 'avalanche', 'polygon', 'arbitrum', 'optimism', 'solana'],
  },
};

export const travelRule: { data: { travel_rule: JsonSchema } } = {
  data: {
    travel_rule: {
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      additionalProperties: false,
      required: ['destination'],
      properties: {
        destination: {
          type: 'object',
          additionalProperties: false,
          required: ['id_doc_type', 'id_doc_country_code'],
          properties: {
            id_doc_type: { type: 'string', enum: ['Passport', 'Driver License', 'ID Card', 'Other'] },
            id_doc_country_code: { type: 'string', minLength: 2, maxLength: 2 },
          },
        },
      },
    },
  },
};

export const rtpSupport: { data: RtpSupport }[] = [
  { data: { routing_number: '021000021', supported: true } },
  { data: { routing_number: '999999999', supported: false } },
];

/** Error responses: method, status and body. */
export const errors: [name: string, status: number, body: Record<string, unknown>][] = [
  ['cancel', 400, {
    message: 'Only transfers funded with crypto (off-ramp and swap) can be cancelled.',
    error: 'Only transfers funded with crypto (off-ramp and swap) can be cancelled.',
    code: 3101,
    error_type: 'transfer.cancel_not_supported',
  }],
  ['cancel', 400, {
    message: 'Only transfers that are pending the customer payment can be cancelled.',
    error: 'Only transfers that are pending the customer payment can be cancelled.',
    code: 3100,
    error_type: 'transfer.cancel_state_invalid',
  }],
  ['cancel', 404, {
    message: 'Transfer not found',
    error: 'Transfer not found',
    code: 2001,
    error_type: 'general.resource_not_found',
  }],
  ['cancel', 409, {
    message: 'Funds have already been received for this transfer, so it can no longer be cancelled.',
    error: 'Funds have already been received for this transfer, so it can no longer be cancelled.',
    code: 3102,
    error_type: 'transfer.cancel_funds_received',
  }],
  ['reissue', 404, {
    message: 'Transfer not found',
    error: 'Transfer not found',
    code: 2001,
    error_type: 'general.resource_not_found',
  }],
  ['reissue', 422, { message: 'Failed to reissue card-binding link' }],
  ['broadcast', 409, {
    message: 'This transfer has already been broadcast; do not sign again.',
    error: 'This transfer has already been broadcast; do not sign again.',
    code: 3092,
    error_type: 'transfer.gasless_already_broadcast',
  }],
  ['broadcast', 422, {
    message: 'The signed payment was refused before broadcast; nothing was sent. The customer may sign again.',
    error: 'The signed payment was refused before broadcast; nothing was sent. The customer may sign again.',
    code: 3097,
    error_type: 'transfer.gasless_verification_failed',
    details: { reason: 'invalid_signature' },
  }],
  ['payments', 404, {
    message: 'Transfer not found',
    error: 'Transfer not found',
    code: 2001,
    error_type: 'general.resource_not_found',
  }],
  ['refunds', 404, {
    message: 'Transfer not found',
    error: 'Transfer not found',
    code: 2001,
    error_type: 'general.resource_not_found',
  }],
  ['pdf', 422, {
    message: 'Only completed transfers have a payment confirmation',
    error_type: 'transfer.not_completed',
  }],
  ['pdf', 422, {
    message: 'This transfer has no payment confirmation',
    error_type: 'transfer.payment_confirmation_unavailable',
  }],
  ['signing', 403, {
    message: 'Gasless off-ramp is not enabled for this application.',
    error: 'Gasless off-ramp is not enabled for this application.',
    code: 3088,
    error_type: 'transfer.gasless_not_enabled',
  }],
  ['signing', 409, {
    message: 'This transfer has already been broadcast; do not sign again.',
    error: 'This transfer has already been broadcast; do not sign again.',
    code: 3092,
    error_type: 'transfer.gasless_already_broadcast',
  }],
];
