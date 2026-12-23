// Example payloads published in the Harbor guides, keys and values unchanged.
import { createHmac } from 'node:crypto';
import type { CustomerWebhookEvent, MicroDepositReceivedEvent, TransferWebhookEvent } from '../src/index.ts';

export const customerEvent: CustomerWebhookEvent = {
  uuid: 'cus_8mlcKk9cN9HjogohJnYHW0dwD6pmFlZnuowUPjLh',
  event: 'customer.agreement.accepted',
  object: 'customer',
  status: 'verified',
  state: 'verified',
  type: 'individual',
  first_name: 'John',
  middle_name: null,
  last_name: 'Morgan',
  email: 'john.morgan@example.com',
  phone_country_code: 'US',
  phone_number: '555-555-1234',
  birth_date: '1988-04-15',
  is_bank_account_linkable: true,
  is_card_linkable: true,
  description: 'Sample individual customer for the docs.',
  intermediary_fi_reference: null,
  created_at: '2026-10-05T04:55:32+00:00',
  updated_at: '2026-10-05T04:55:51+00:00',
  has_signed_agreement: true,
  agreement_link: null,
  verification_link: null,
  rfi_link: null,
  kyc_level: null,
};

export const transferEvent: TransferWebhookEvent = {
  uuid: 'transfer_Tn5n0O5cBNVYN3KwOXMU43PJe3xPmsXZby54gcVJ',
  event: 'transfer.status.completed',
  object: 'transfer',
  status: 'completed',
  sub_status: null,
  type: 'on-ramp',
  settlement_strategy: 'immediate',
  source_received: true,
  source: { asset: 'USD', amount: '100.08000000' },
  destination: {
    asset: 'USDC',
    chain: 'ethereum',
    address: '0x76da4165da3d87b0dfcfeb867a31a0d7ab9884a5',
    address_memo: null,
    is_self_transfer: false,
    beneficiary_name: 'Sample Beneficiary',
    amount: '100.00000000',
    transfer_purpose: 'TRANSFER_TO_OWN_ACCOUNT',
    beneficiary_receiving_wallet_type: null,
    beneficiary_institution_name: null,
  },
  application_transfer_uuid: 'docs-webhook-test-1791185747',
  transfer_instructions: {
    account_number: '359946862018',
    routing_number: '021214891',
    bank_name: 'Cross River Bank',
    bank_address: 'Cross River Bank, 885 Teaneck Rd, Teaneck, NJ 07666',
    account_holder_name: 'Jane Doe',
    narrative: '3608349202',
  },
  commission: { percentage: '0', amount: '0.00' },
  receipt: {
    initial_asset: 'USD',
    initial_amount: '100.08000000',
    commission_fee: '0.00',
    harbor_fee: '0.10',
    final_asset: 'USDC',
    final_amount: '100.00000000',
    exchange_rate: '0.99930000',
    transaction_hash: 'SIMULATED_COMPLETED_GIZUZTIIPJ',
    tracking_number_status: null,
  },
  meta_data: null,
  crypto_pay_in_expired_at: null,
  created_at: '2026-10-05T07:35:49+00:00',
  updated_at: '2026-10-05T07:36:20+00:00',
};

export const microDepositEvent: MicroDepositReceivedEvent = {
  object: 'bank_test_deposit',
  event: 'bank_account.micro_deposit.received',
  account_number: '312345678901',
  amount: '0.24',
  currency: 'USD',
  description: 'ACCTVERIFY',
  received_at: '2026-07-30T03:08:10+00:00',
  crb_ach_transaction_id: 1234,
  customer_id: 'cus_EXAMPLEcustomerid00000000000000000000000',
};

export const SECRET = 'whs_test_secret';
export const NOW = 1791185782;

/** HMAC over raw bytes, independent of the implementation. */
export function sign(payload: string | Uint8Array, { t = String(NOW), secret = SECRET } = {}): string {
  return createHmac('sha256', secret).update(`${t}.`).update(payload).digest('hex');
}

export function header(payload: string | Uint8Array, options: { t?: string; secret?: string } = {}): string {
  return `t=${options.t ?? NOW},v1=${sign(payload, options)}`;
}
