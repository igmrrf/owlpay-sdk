// Type-level tests: `tsc --noEmit` checks them; bun runs the trivial assertions.
import { describe, test, expect } from 'bun:test';
import { isCustomerEvent, isTransferEvent, isWebhookEvent } from '../src/index.ts';
import type {
  CreateSubscriptionRequest,
  CustomerWebhookEvent,
  MicroDepositReceivedEvent,
  OwlPaySDK,
  Paginated,
  PaginatedResponse,
  Transfer,
  TransferFee,
  TransferStatus,
  TransferSubStatus,
  TransferWebhookEvent,
  UnknownWebhookEvent,
  WebhookEvent,
  WebhookEventType,
  WebhookSubscription,
} from '../src/index.ts';
import { microDepositEvent, transferEvent } from './webhook-fixtures.ts';

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
/** Fails to compile unless `T` is `true`. */
function assertType<T extends true>(): T | void {}

/** The listed names only, without the `string & {}` and template members that accept anything. */
type Listed<T> = T extends string
  ? string extends T
    ? never
    : `customer.${string}` extends T
      ? never
      : `transfer.${string}` extends T
        ? never
        : T
  : never;

const EVENT_NAMES = [
  '*',
  'customer.*',
  'customer_onboarding.*',
  'transfer.*',
  'transfer.sub_status.*',
  'deposit_account.*',
  'bank_account.*',
  'wallet.*',
  'payment_intent.*',
  'settlement.*',
  'settlement_setting.*',
  'balance_account.*',
  'balance.*',
  'customer.agreement.accepted',
  'customer.agreement.update_required',
  'customer.kyc.verifying',
  'customer.kyc.verified',
  'customer.kyc.rejected',
  'customer.kyc.declined',
  'customer.kyc.revoked',
  'customer.kyc_level.changed',
  'customer.rfi.raised',
  'customer.rfi.resolved',
  'customer_onboarding.submitted',
  'customer_onboarding.action_required',
  'customer_onboarding.verified',
  'customer_onboarding.declined',
  'customer_onboarding.failed',
  'customer_onboarding.rejected',
  'transfer.deposit.created',
  'transfer.source_received',
  'transfer.source_authorized',
  'transfer.status.pending_harbor',
  'transfer.status.pending_external',
  'transfer.status.on_hold',
  'transfer.status.request_for_information',
  'transfer.status.completed',
  'transfer.status.rejected',
  'transfer.status.expired',
  'transfer.status.refunded',
  'transfer.status.cancelled',
  'transfer.sub_status.awaiting_settlement',
  'transfer.sub_status.cpn_rfi',
  'transfer.sub_status.cpn_rfi_submitted',
  'transfer.sub_status.pending_sender_info',
  'transfer.sub_status.awaiting_customer_authorization',
  'deposit_account.activated',
  'deposit_account.failed',
  'deposit_account.disabled',
  'bank_account.micro_deposit.received',
  'wallet.balance.updated',
  'balance_account.activated',
  'balance_account.unavailable',
  'balance.topped_up',
  'balance.refunded',
  'balance.returned',
  'balance.debited',
  'balance.crypto_deposit.updated',
  'payment_intent.status.pending_harbor',
  'payment_intent.status.on_hold',
  'payment_intent.status.request_for_information',
  'payment_intent.status.completed',
  'payment_intent.status.expired',
  'payment_intent.status.pending_broadcast_confirmation',
  'payment_intent.status.reject',
  'settlement.status.held',
  'settlement.status.completed',
  'settlement.status.rejected',
  'settlement.status.failed',
  'settlement_setting.disabled',
] as const;

describe('WebhookEventType (type level)', () => {
  test('lists exactly the documented names, and accepts any other string', () => {
    assertType<Equal<Listed<WebhookEventType>, (typeof EVENT_NAMES)[number]>>();
    const all: WebhookEventType[] = [...EVENT_NAMES, 'something.new'];
    // 69 names in the API reference plus the retired customer_onboarding.rejected.
    expect(new Set(EVENT_NAMES).size).toBe(70);
    expect(all.length).toBe(71);
  });
});

describe('WebhookEvent (type level)', () => {
  test('guards narrow to one member', () => {
    const check = (event: WebhookEvent) => {
      if (isCustomerEvent(event)) {
        assertType<Equal<typeof event, CustomerWebhookEvent>>();
        return event.email;
      }
      if (isTransferEvent(event)) {
        assertType<Equal<typeof event, TransferWebhookEvent>>();
        return event.receipt.final_amount;
      }
      if (isWebhookEvent(event, 'bank_account.micro_deposit.received')) {
        assertType<Equal<typeof event, MicroDepositReceivedEvent>>();
        return event.amount;
      }
      assertType<Equal<typeof event, UnknownWebhookEvent>>();
      return event.event;
    };
    expect(check(transferEvent)).toBe('100.00000000');
    expect(check(microDepositEvent)).toBe('0.24');
  });

  test('isWebhookEvent narrows the event name and keeps the union in the other branch', () => {
    const check = (event: WebhookEvent, anyName: string) => {
      if (isWebhookEvent(event, 'transfer.status.completed')) {
        assertType<Equal<typeof event.event, 'transfer.status.completed'>>();
        return event.uuid;
      }
      if (isWebhookEvent(event, 'wallet.balance.updated')) {
        assertType<Equal<typeof event.event, 'wallet.balance.updated'>>();
        assertType<Equal<typeof event.balance, unknown>>();
      }
      // A name known only at runtime cannot narrow.
      if (!isWebhookEvent(event, anyName)) assertType<Equal<typeof event, WebhookEvent>>();
      return undefined;
    };
    expect(check(transferEvent, 'x')).toBe(transferEvent.uuid);
  });

  test('an event needs a guard before its fields can be read', () => {
    const read = (event: WebhookEvent) =>
      // @ts-expect-error a micro deposit has no uuid
      event.uuid;
    // @ts-expect-error a transfer event name does not fit a customer payload
    const name: CustomerWebhookEvent['event'] = 'transfer.status.completed';
    // @ts-expect-error a customer_onboarding event is not a customer event
    const onboarding: CustomerWebhookEvent['event'] = 'customer_onboarding.verified';
    // @ts-expect-error object is always bank_test_deposit
    const object: MicroDepositReceivedEvent['object'] = 'customer';
    expect([read, name, onboarding, object].length).toBe(4);
  });
});

describe('webhook subscriptions (type level)', () => {
  test('update needs both name and enabled', () => {
    // Type-only: never called.
    const run = (sdk: OwlPaySDK) => [
      sdk.webhooks.update('sub_1', { name: 'x', enabled: true }, 'key'),
      // @ts-expect-error enabled is required
      sdk.webhooks.update('sub_1', { name: 'x' }),
      // @ts-expect-error name is required
      sdk.webhooks.update('sub_1', { enabled: true }),
      // @ts-expect-error endpoint cannot be changed
      sdk.webhooks.update('sub_1', { name: 'x', enabled: true, endpoint: 'https://example.com' }),
    ];
    expect(typeof run).toBe('function');
  });

  test('notification_types is optional on create, endpoint is not', () => {
    const ok: CreateSubscriptionRequest = { endpoint: 'https://example.com/hook' };
    // @ts-expect-error endpoint is required
    const bad: CreateSubscriptionRequest = { notification_types: ['*'] };
    expect([ok, bad].length).toBe(2);
  });

  test('list fits both page types', () => {
    const run = async (sdk: OwlPaySDK) => {
      const page = await sdk.webhooks.list({ page: 2 });
      const current: Paginated<WebhookSubscription> = page;
      const older: PaginatedResponse<WebhookSubscription> = page;
      return [current, older, page.data[0]?.callback_secret, page.data[0]?.id];
    };
    expect(typeof run).toBe('function');
  });
});

describe('Transfer (type level)', () => {
  test('sub_status, status and fee type are open', () => {
    assertType<
      Equal<
        Listed<TransferSubStatus>,
        | 'awaiting_settlement'
        | 'cpn_rfi'
        | 'cpn_rfi_submitted'
        | 'awaiting_customer_authorization'
        | 'pending_sender_info'
      >
    >();
    assertType<Equal<Extract<Listed<TransferStatus>, 'pending_card_binding'>, 'pending_card_binding'>>();
    const status: TransferStatus = 'something_new';
    const subStatus: Transfer['sub_status'] = null;
    const fee: TransferFee = {
      type: 'BLOCKCHAIN_NETWORK_FEE',
      amount: '0.10',
      currency: 'USDC',
      charge_from: 'source',
      payer: 'x',
      label: 'Network fee',
      is_deducted_from_amount: true,
    };
    expect([status, subStatus, fee].length).toBe(3);
  });

  test('new fields are optional and the older ones stay required', () => {
    assertType<Equal<Transfer['on_behalf_of'], string>>();
    assertType<Equal<Transfer['fees'], TransferFee[]>>();
    assertType<Equal<Transfer['sub_status'], TransferSubStatus | null | undefined>>();
    // @ts-expect-error may be missing
    const read = (t: Transfer): string => t.source.authorized_at;
    expect(typeof read).toBe('function');
  });
});
