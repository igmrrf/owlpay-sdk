import type {
  CreateTransferRequest,
  ListTransfersParams,
  Paginated,
  Transfer,
  TransferResponse,
  WithdrawalSetting,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';
import { collectAll, paginate, toQueryParams } from '../pagination.ts';

export class TransfersService {
  constructor(private client: OwlPayClient) {}

  /**
   * Create a transfer. `application_transfer_uuid` is sent as the idempotency key, so repeating the same call is safe,
   * also after a timeout or an error with code `2004` (the first request is still being processed).
   *
   * Resending a corrected body under the same `application_transfer_uuid` returns the original response: the new
   * body is ignored. Use a new uuid when you fix a request.
   */
  create(req: CreateTransferRequest): Promise<TransferResponse> {
    return this.client.post<TransferResponse>('/api/v2/transfers', req, {
      idempotencyKey: req.application_transfer_uuid,
    });
  }

  get(uuid: string): Promise<TransferResponse> {
    return this.client.get<TransferResponse>(`/api/v2/transfers/${encodeURIComponent(uuid)}`);
  }

  /**
   * List one page of transfers. The page size is fixed by the server.
   * @example
   * const { data, links, meta } = await sdk.transfers.list({ type: 'off-ramp', page: 2 });
   */
  list(params?: ListTransfersParams): Promise<Paginated<Transfer>>;
  /** @deprecated Pass {@link ListTransfersParams}, with `page` as a number. `per_page` has no effect. */
  list(params?: Record<string, string>): Promise<Paginated<Transfer>>;
  list(params?: ListTransfersParams | Record<string, string>): Promise<Paginated<Transfer>> {
    return this.client.get<Paginated<Transfer>>('/api/v2/transfers', toQueryParams(params));
  }

  /**
   * Iterate over every transfer matching `params`, fetching pages on demand.
   * Starts at `params.page` (default 1). API errors are thrown from the loop.
   * @example
   * for await (const transfer of sdk.transfers.iterate({ status: 'completed' })) { ... }
   */
  iterate(params?: ListTransfersParams): AsyncGenerator<Transfer, void, undefined> {
    return paginate<Transfer, ListTransfersParams>((p) => this.list(p), params);
  }

  /**
   * Fetch every transfer matching `params` into one array. Use `iterate` for large lists.
   * @example
   * // After a timeout: was the create accepted?
   * const [transfer] = await sdk.transfers.listAll({ application_transfer_uuid });
   */
  listAll(params?: ListTransfersParams): Promise<Transfer[]> {
    return collectAll(this.iterate(params));
  }

  getWithdrawalSettings(): Promise<{ data: WithdrawalSetting[] }> {
    return this.client.get<{ data: WithdrawalSetting[] }>(
      '/api/v2/transfers/withdrawal_settings',
    );
  }

  simulatePaid(uuid: string, idempotencyKey?: string): Promise<{ message: string }> {
    if (this.client.environment === 'production') {
      throw new Error('simulatePaid is only available in the sandbox environment');
    }
    return this.client.post<{ message: string }>(
      `/api/v1/transfers/${encodeURIComponent(uuid)}/simulate-paid`,
      undefined,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  simulateCompleted(uuid: string, idempotencyKey?: string): Promise<{ message: string }> {
    if (this.client.environment === 'production') {
      throw new Error('simulateCompleted is only available in the sandbox environment');
    }
    return this.client.post<{ message: string }>(
      `/api/v1/transfers/${encodeURIComponent(uuid)}/simulate-completed`,
      undefined,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }
}
