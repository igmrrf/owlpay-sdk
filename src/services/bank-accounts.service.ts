import type {
  BankWidgetRequest,
  BankWidgetResponse,
  LinkedBankAccountsResponse,
  LinkedBankAccount,
  SyncBankAccountsResponse,
  UnlinkResponse,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';

export class BankAccountsService {
  constructor(private client: OwlPayClient) {}

  getWidgetUrl(
    customerUuid: string,
    req: BankWidgetRequest,
    idempotencyKey?: string,
  ): Promise<BankWidgetResponse> {
    return this.client.post<BankWidgetResponse>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/bank-connections/widget-url`,
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  list(customerUuid: string): Promise<LinkedBankAccountsResponse> {
    return this.client.get<LinkedBankAccountsResponse>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/linked-bank-accounts`,
    );
  }

  get(customerUuid: string, accountId: string): Promise<{ data: LinkedBankAccount }> {
    return this.client.get<{ data: LinkedBankAccount }>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/linked-bank-accounts/${encodeURIComponent(accountId)}`,
    );
  }

  /**
   * Start a sync of the customer's linked bank accounts. Harbor syncs in the background, so this resolves before the
   * sync is done.
   */
  sync(customerUuid: string, idempotencyKey?: string): Promise<SyncBankAccountsResponse> {
    return this.client.post<SyncBankAccountsResponse>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/bank-connections/sync`,
      undefined,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /**
   * Get the URL of the widget where the customer reconnects a bank account whose `connection_status` is not `CONNECTED`.
   * To link a new bank account, use {@link BankAccountsService.getWidgetUrl}.
   * @param accountId - `id` of the linked bank account.
   * @example
   * const { data } = await sdk.bankAccounts.getUpdateWidgetUrl(customerUuid, account.id);
   * // send the customer to data.widget_url
   */
  getUpdateWidgetUrl(
    customerUuid: string,
    accountId: string,
    idempotencyKey?: string,
  ): Promise<BankWidgetResponse> {
    return this.client.post<BankWidgetResponse>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/bank-connections/${encodeURIComponent(accountId)}/widget-update-url`,
      undefined,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /**
   * Unlink a bank account from the customer. It leaves the list and can no longer pay for new transfers. Existing
   * transfers keep their reference to it. Unlinking it again returns the same response.
   *
   * If it is the last account of its bank connection, Harbor removes the connection too. Linking the bank again gives
   * its accounts new IDs.
   *
   * Throws an `OwlPayAPIError` with:
   * - status `409`, code `5007` (`bank_connection.in_use`) while a transfer that uses the account has not reached a
   *   final status. Try again when it has. The transfers are in `body.details.transfer_uuids`.
   * - status `502`, code `5006` (`bank_connection.failed_to_unlink`) when the bank connection provider could not remove
   *   the account and the retries ran out. The account stays linked, so you can try again.
   */
  unlink(customerUuid: string, accountId: string): Promise<UnlinkResponse> {
    return this.client.delete<UnlinkResponse>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/linked-bank-accounts/${encodeURIComponent(accountId)}`,
    );
  }
}
