import type { BindCardRequest, CustomerCard, UnlinkResponse } from '../types.ts';
import type { OwlPayClient } from '../client.ts';

export class CardsService {
  constructor(private client: OwlPayClient) {}

  bind(
    customerUuid: string,
    req: BindCardRequest,
    idempotencyKey?: string,
  ): Promise<{ data: CustomerCard }> {
    return this.client.post<{ data: CustomerCard }>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/cards`,
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  list(customerUuid: string): Promise<{ data: CustomerCard[] }> {
    return this.client.get<{ data: CustomerCard[] }>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/cards`,
    );
  }

  /**
   * Get one card.
   * @deprecated Harbor does not document this endpoint. It will be removed in 2.0.0. Use {@link CardsService.list} and
   * find the card by `uuid`.
   */
  get(customerUuid: string, cardUuid: string): Promise<{ data: CustomerCard }> {
    return this.client.get<{ data: CustomerCard }>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/cards/${encodeURIComponent(cardUuid)}`,
    );
  }

  /**
   * Unlink a debit or credit card from the customer. It leaves the list and can no longer be used as `linked_card_id`
   * for new transfers. Existing transfers keep their reference to it. Unlinking it again returns the same response.
   *
   * Throws an `OwlPayAPIError` with:
   * - status `409`, code `6006` (`card.in_use`) while a transfer that uses the card as its source or destination has
   *   not reached a final status: `completed`, `refunded`, `expired`, `cancelled`, `reject`, `error`, `too_small` or
   *   `too_large`. Try again when it has. The transfers are in `body.details.transfer_uuids`.
   * - status `502`, code `6005` (`card.failed_to_unlink`) when the card provider could not disable a credit card and
   *   the retries ran out. The card stays linked, so you can try again.
   * @param cardUuid - `uuid` of the card, from {@link CardsService.list}.
   */
  unlink(customerUuid: string, cardUuid: string): Promise<UnlinkResponse> {
    return this.client.delete<UnlinkResponse>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/cards/${encodeURIComponent(cardUuid)}`,
    );
  }
}
