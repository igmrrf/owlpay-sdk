import type {
  CreateWalletRequest,
  ListWalletsParams,
  Paginated,
  UpdateWalletRequest,
  Wallet,
  WalletBalance,
  WalletRecord,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';
import { collectAll, paginate, toQueryParams } from '../pagination.ts';

export class WalletsService {
  constructor(private client: OwlPayClient) {}

  create(req: CreateWalletRequest, idempotencyKey?: string): Promise<{ data: Wallet }> {
    return this.client.post<{ data: Wallet }>('/api/v1/wallets', req, idempotencyKey ? { idempotencyKey } : {});
  }

  /**
   * List one page of wallets.
   * @example
   * const { data, links, meta } = await sdk.wallets.list({ page: 2 });
   */
  list(params?: ListWalletsParams): Promise<Paginated<Wallet>> {
    return this.client.get<Paginated<Wallet>>('/api/v1/wallets', toQueryParams(params));
  }

  /**
   * Iterate over every wallet, fetching pages on demand. Starts at `params.page` (default 1). API errors are thrown
   * from the loop.
   * @example
   * for await (const wallet of sdk.wallets.iterate()) { ... }
   */
  iterate(params?: ListWalletsParams): AsyncGenerator<Wallet, void, undefined> {
    return paginate<Wallet, ListWalletsParams>((p) => this.list(p), params);
  }

  /** Fetch every wallet into one array. Use `iterate` for large lists. */
  listAll(params?: ListWalletsParams): Promise<Wallet[]> {
    return collectAll(this.iterate(params));
  }

  get(uuid: string): Promise<{ data: Wallet }> {
    return this.client.get<{ data: Wallet }>(`/api/v1/wallets/${encodeURIComponent(uuid)}`);
  }

  /**
   * Update a wallet's `application_reference_id` and `description`.
   *
   * **Warning:** Harbor clears a field you leave out to `null`. Send both fields every time, also the one that does not
   * change. `meta_data` can only be set on create and is not sent.
   * @example
   * const { data: wallet } = await sdk.wallets.get(uuid);
   * await sdk.wallets.update(uuid, {
   *   application_reference_id: wallet.application_reference_id,
   *   description: 'New description',
   * });
   */
  update(
    uuid: string,
    data: UpdateWalletRequest,
    idempotencyKey?: string,
  ): Promise<{ data: Wallet }> {
    const body: UpdateWalletRequest = {};
    if (data.application_reference_id !== undefined) body.application_reference_id = data.application_reference_id;
    if (data.description !== undefined) body.description = data.description;
    return this.client.patch<{ data: Wallet }>(
      `/api/v1/wallets/${encodeURIComponent(uuid)}`,
      body,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /** Delete a wallet. Harbor sends no response body, so this resolves to nothing. */
  delete(uuid: string): Promise<void> {
    return this.client.delete<void>(`/api/v1/wallets/${encodeURIComponent(uuid)}`);
  }

  getBalances(uuid: string): Promise<{ data: WalletBalance[] }> {
    return this.client.get<{ data: WalletBalance[] }>(`/api/v1/wallets/${encodeURIComponent(uuid)}/balances`);
  }

  getRecords(
    uuid: string,
    params?: { page?: string; per_page?: string },
  ): Promise<{ data: WalletRecord[] }> {
    return this.client.get<{ data: WalletRecord[] }>(
      `/api/v1/wallets/${encodeURIComponent(uuid)}/records`,
      toQueryParams(params),
    );
  }
}
