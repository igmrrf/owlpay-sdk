import type { QuoteRequest, QuoteRequirements, QuoteResponse } from '../types.ts';
import type { OwlPayClient } from '../client.ts';

export class QuotesService {
  constructor(private client: OwlPayClient) {}

  create(req: QuoteRequest, idempotencyKey?: string): Promise<QuoteResponse> {
    return this.client.post<QuoteResponse>('/api/v2/transfers/quotes', req, idempotencyKey ? { idempotencyKey } : {});
  }

  /**
   * Get the JSON Schema (Draft 2020-12) that the `transfers.create` body must match for this quote.
   * An unknown quote throws a `404` with code `2001`.
   */
  getRequirements(quoteId: string): Promise<QuoteRequirements> {
    return this.client.get<QuoteRequirements>(
      `/api/v2/transfers/quotes/${encodeURIComponent(quoteId)}/requirements`,
    );
  }
}
