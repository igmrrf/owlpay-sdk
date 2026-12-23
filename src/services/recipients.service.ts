import type {
  CreateRecipientRequest,
  DeleteRecipientResponse,
  ListRecipientsParams,
  Paginated,
  Recipient,
  UpdateRecipientRequest,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';
import { collectAll, paginate, toQueryParams } from '../pagination.ts';

/** Saved payout destinations of your application. */
export class RecipientsService {
  constructor(private client: OwlPayClient) {}

  /**
   * Save a recipient. To use it, send its `uuid` as `recipient_id` when you create a transfer.
   *
   * Harbor does not check the paths in `payload`: a misspelled one is saved without an error and never used.
   * A recipient is for one route (one country and payment method), so save one per route.
   * @example
   * await sdk.recipients.create({
   *   name: 'Sam Rivera - SPEI',
   *   payload: {
   *     'destination.beneficiary_info.beneficiary_name': 'Sam Rivera',
   *     'destination.payout_instrument.mx_clabe': '032180000118359719',
   *   },
   * });
   */
  create(req: CreateRecipientRequest, idempotencyKey?: string): Promise<{ data: Recipient }> {
    return this.client.post<{ data: Recipient }>(
      '/api/v1/applications/recipients',
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  get(uuid: string): Promise<{ data: Recipient }> {
    return this.client.get<{ data: Recipient }>(`/api/v1/applications/recipients/${encodeURIComponent(uuid)}`);
  }

  /**
   * List one page of recipients. Page size is set by the server.
   * @example
   * const { data, links, meta } = await sdk.recipients.list({ page: 2 });
   */
  list(params?: ListRecipientsParams): Promise<Paginated<Recipient>> {
    return this.client.get<Paginated<Recipient>>('/api/v1/applications/recipients', toQueryParams(params));
  }

  /**
   * Iterate over every recipient, fetching pages on demand.
   * Starts at `params.page` (default 1). API errors are thrown from the loop.
   * @example
   * for await (const recipient of sdk.recipients.iterate()) { ... }
   */
  iterate(params?: ListRecipientsParams): AsyncGenerator<Recipient, void, undefined> {
    return paginate<Recipient, ListRecipientsParams>((p) => this.list(p), params);
  }

  /** Fetch every recipient into one array. Use `iterate` for large lists. */
  listAll(params?: ListRecipientsParams): Promise<Recipient[]> {
    return collectAll(this.iterate(params));
  }

  /**
   * Update a recipient's `name`, `payload`, or both.
   *
   * **Warning:** a `payload` replaces the saved one in full, so Harbor deletes the paths you leave out. To change one
   * path, send the whole payload. To change only the name, leave `payload` out.
   * @example
   * const { data: recipient } = await sdk.recipients.get(uuid);
   * await sdk.recipients.update(uuid, {
   *   payload: { ...recipient.payload, 'destination.transfer_purpose': 'SALARY' },
   * });
   */
  update(uuid: string, req: UpdateRecipientRequest, idempotencyKey?: string): Promise<{ data: Recipient }> {
    return this.client.put<{ data: Recipient }>(
      `/api/v1/applications/recipients/${encodeURIComponent(uuid)}`,
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  delete(uuid: string): Promise<DeleteRecipientResponse> {
    return this.client.delete<DeleteRecipientResponse>(
      `/api/v1/applications/recipients/${encodeURIComponent(uuid)}`,
    );
  }
}
