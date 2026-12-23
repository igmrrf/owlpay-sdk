import type {
  CreateDepositAccountRequest,
  DepositAccount,
  ListDepositAccountsParams,
  Paginated,
  SimulateDepositAccountPaymentRequest,
  SimulatedDepositAccountPayment,
  UpdateDepositAccountRequest,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';
import { collectAll, paginate, toQueryParams } from '../pagination.ts';

export class DepositAccountsService {
  constructor(private client: OwlPayClient) {}

  /**
   * Create a deposit account for a verified customer. It starts as `provisioning`, and `deposit_instructions` stays
   * `null` until it is `active`: wait for the `deposit_account.activated` webhook, or call `get`.
   * @example
   * const { data: account } = await sdk.depositAccounts.create(customerUuid, {
   *   source_country: 'US',
   *   destination: {
   *     type: 'external_address', chain: 'ethereum', address: '0x...',
   *     transfer_purpose: 'TRANSFER_TO_OWN_ACCOUNT',
   *     beneficiary_receiving_wallet_type: 'non_custodial',
   *     beneficiary_institution_name: 'Self-hosted wallet',
   *   },
   * });
   */
  create(
    customerUuid: string,
    req: CreateDepositAccountRequest,
    idempotencyKey?: string,
  ): Promise<{ data: DepositAccount }> {
    return this.client.post<{ data: DepositAccount }>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/deposit_accounts`,
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /** List one page of a customer's deposit accounts, newest first. */
  list(customerUuid: string, params?: ListDepositAccountsParams): Promise<Paginated<DepositAccount>> {
    return this.client.get<Paginated<DepositAccount>>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/deposit_accounts`,
      toQueryParams(params),
    );
  }

  /**
   * Iterate over every deposit account of a customer, fetching pages on demand. Starts at `params.page` (default 1).
   * API errors are thrown from the loop.
   */
  iterate(customerUuid: string, params?: ListDepositAccountsParams): AsyncGenerator<DepositAccount, void, undefined> {
    return paginate<DepositAccount, ListDepositAccountsParams>((p) => this.list(customerUuid, p), params);
  }

  /** Fetch every deposit account of a customer into one array. */
  listAll(customerUuid: string, params?: ListDepositAccountsParams): Promise<DepositAccount[]> {
    return collectAll(this.iterate(customerUuid, params));
  }

  get(uuid: string): Promise<{ data: DepositAccount }> {
    return this.client.get<{ data: DepositAccount }>(`/api/v1/deposit_accounts/${encodeURIComponent(uuid)}`);
  }

  /**
   * Change the destination or commission of an active deposit account, or close it.
   *
   * **Warning:** `status: 'disabled'` is permanent. The account cannot be enabled again. Other changes in the same
   * request are applied first.
   */
  update(
    uuid: string,
    req: UpdateDepositAccountRequest,
    idempotencyKey?: string,
  ): Promise<{ data: DepositAccount }> {
    return this.client.patch<{ data: DepositAccount }>(
      `/api/v1/deposit_accounts/${encodeURIComponent(uuid)}`,
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /** Simulate a bank transfer into an active deposit account (sandbox only; throws in production). */
  simulatePayment(
    uuid: string,
    req: SimulateDepositAccountPaymentRequest,
    idempotencyKey?: string,
  ): Promise<{ data: SimulatedDepositAccountPayment }> {
    if (this.client.environment === 'production') {
      throw new Error('simulatePayment is only available in the sandbox environment');
    }
    return this.client.post<{ data: SimulatedDepositAccountPayment }>(
      `/api/v1/deposit_accounts/${encodeURIComponent(uuid)}/simulate_payment`,
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }
}
