import type {
  BalanceAccount,
  BalanceAccountCryptoDeposit,
  BalanceAccountDepositAddresses,
  BalanceAccountListParams,
  BalanceAccountTransaction,
  RequestBalanceAccountRequest,
  SimulateBalanceAccountPaymentRequest,
  SimulatedBalanceAccountPayment,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';
import type { CursorPage } from '../pagination.ts';
import { collectAll, paginateCursor, toQueryParams } from '../pagination.ts';

/** The USD balance account of a customer. Each customer has at most one, so every method takes the customer's uuid. */
export class BalanceAccountsService {
  constructor(private client: OwlPayClient) {}

  /**
   * Request a balance account for a customer. It opens at once if the customer is ready. Otherwise the status is
   * `provisioning`, and Harbor sends `balance_account.activated` when the account opens.
   *
   * Requesting again changes nothing, not even `topup_fee`, and returns the current status. If the customer cannot have
   * an account, this throws an `OwlPayAPIError` with status `422` and code `3112`.
   */
  request(
    customerUuid: string,
    req: RequestBalanceAccountRequest = {},
    idempotencyKey?: string,
  ): Promise<{ data: BalanceAccount }> {
    return this.client.post<{ data: BalanceAccount }>(
      this.path(customerUuid),
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /**
   * Get the status of a customer's balance account, and its bank details and balance once it is active.
   * @example
   * const { data: account } = await sdk.balanceAccounts.get(customerUuid);
   * if (account.status === 'active') console.log(account.balance.spendable);
   */
  get(customerUuid: string): Promise<{ data: BalanceAccount }> {
    return this.client.get<{ data: BalanceAccount }>(this.path(customerUuid));
  }

  /** List one page of transactions, newest first. Empty unless the account is active. */
  listTransactions(
    customerUuid: string,
    params?: BalanceAccountListParams,
  ): Promise<CursorPage<BalanceAccountTransaction>> {
    return this.client.get<CursorPage<BalanceAccountTransaction>>(
      `${this.path(customerUuid)}/transactions`,
      toQueryParams(params),
    );
  }

  /**
   * Iterate over every transaction, fetching pages on demand. Starts at `params.cursor` (default: the newest). API
   * errors are thrown from the loop.
   */
  iterateTransactions(
    customerUuid: string,
    params?: BalanceAccountListParams,
  ): AsyncGenerator<BalanceAccountTransaction, void, undefined> {
    return paginateCursor<BalanceAccountTransaction, BalanceAccountListParams>(
      (p) => this.listTransactions(customerUuid, p),
      params,
    );
  }

  /** Fetch every transaction into one array. Use `iterateTransactions` for long histories. */
  listAllTransactions(customerUuid: string, params?: BalanceAccountListParams): Promise<BalanceAccountTransaction[]> {
    return collectAll(this.iterateTransactions(customerUuid, params));
  }

  /** List one page of the USDC transfers seen on the customer's deposit addresses, newest first. */
  listCryptoDeposits(
    customerUuid: string,
    params?: BalanceAccountListParams,
  ): Promise<CursorPage<BalanceAccountCryptoDeposit>> {
    return this.client.get<CursorPage<BalanceAccountCryptoDeposit>>(
      `${this.path(customerUuid)}/crypto_deposits`,
      toQueryParams(params),
    );
  }

  /**
   * Iterate over every USDC deposit, fetching pages on demand. Starts at `params.cursor` (default: the newest). API
   * errors are thrown from the loop.
   */
  iterateCryptoDeposits(
    customerUuid: string,
    params?: BalanceAccountListParams,
  ): AsyncGenerator<BalanceAccountCryptoDeposit, void, undefined> {
    return paginateCursor<BalanceAccountCryptoDeposit, BalanceAccountListParams>(
      (p) => this.listCryptoDeposits(customerUuid, p),
      params,
    );
  }

  /** Fetch every USDC deposit into one array. Use `iterateCryptoDeposits` for long histories. */
  listAllCryptoDeposits(
    customerUuid: string,
    params?: BalanceAccountListParams,
  ): Promise<BalanceAccountCryptoDeposit[]> {
    return collectAll(this.iterateCryptoDeposits(customerUuid, params));
  }

  /**
   * Get the addresses that top up the account with USDC. `minimum` sits next to `data`, not in it.
   *
   * **Warning:** send only USDC, only on the listed chains, and at least `minimum`. Anything else is not added to the
   * balance.
   */
  getDepositAddresses(customerUuid: string): Promise<BalanceAccountDepositAddresses> {
    return this.client.get<BalanceAccountDepositAddresses>(`${this.path(customerUuid)}/deposit_addresses`);
  }

  /** Simulate a bank transfer into an active balance account (sandbox only; throws in production). */
  simulatePayment(
    customerUuid: string,
    req: SimulateBalanceAccountPaymentRequest,
    idempotencyKey?: string,
  ): Promise<{ data: SimulatedBalanceAccountPayment }> {
    if (this.client.environment === 'production') {
      throw new Error('simulatePayment is only available in the sandbox environment');
    }
    return this.client.post<{ data: SimulatedBalanceAccountPayment }>(
      `${this.path(customerUuid)}/simulate_payment`,
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  private path(customerUuid: string): string {
    return `/api/v2/customers/${encodeURIComponent(customerUuid)}/balance_account`;
  }
}
