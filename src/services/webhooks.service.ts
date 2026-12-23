import type {
  CreateSubscriptionRequest,
  ListSubscriptionsParams,
  UpdateSubscriptionRequest,
  WebhookSubscription,
  WebhookSubscriptionPage,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';
import { collectAll, paginate, toQueryParams } from '../pagination.ts';

export class WebhooksService {
  constructor(private client: OwlPayClient) {}

  /** List one page of subscriptions. Page size is set by the server. */
  list(params?: ListSubscriptionsParams): Promise<WebhookSubscriptionPage> {
    return this.client.get<WebhookSubscriptionPage>('/api/v1/notifications/subscriptions', toQueryParams(params));
  }

  /**
   * Iterate over every subscription, fetching pages on demand.
   * Starts at `params.page` (default 1). API errors are thrown from the loop.
   */
  iterate(params?: ListSubscriptionsParams): AsyncGenerator<WebhookSubscription, void, undefined> {
    return paginate<WebhookSubscription, ListSubscriptionsParams>((p) => this.list(p), params);
  }

  /** Fetch every subscription into one array. */
  listAll(params?: ListSubscriptionsParams): Promise<WebhookSubscription[]> {
    return collectAll(this.iterate(params));
  }

  /** Create a subscription. Store the `callback_secret` from the response: it verifies incoming webhooks. */
  create(
    req: CreateSubscriptionRequest,
    idempotencyKey?: string,
  ): Promise<{ data: WebhookSubscription }> {
    return this.client.post<{ data: WebhookSubscription }>(
      '/api/v1/notifications/subscriptions',
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  get(uuid: string): Promise<{ data: WebhookSubscription }> {
    return this.client.get<{ data: WebhookSubscription }>(
      `/api/v1/notifications/subscriptions/${encodeURIComponent(uuid)}`,
    );
  }

  /**
   * Rename, enable or disable a subscription. Send both fields every time.
   *
   * `endpoint` and `notification_types` cannot be changed: Harbor ignores them here. Create a new subscription and delete
   * the old one instead.
   */
  update(
    uuid: string,
    req: UpdateSubscriptionRequest,
    idempotencyKey?: string,
  ): Promise<{ data: WebhookSubscription }> {
    return this.client.put<{ data: WebhookSubscription }>(
      `/api/v1/notifications/subscriptions/${encodeURIComponent(uuid)}`,
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  delete(uuid: string): Promise<{ message: string; data?: null }> {
    return this.client.delete<{ message: string; data?: null }>(
      `/api/v1/notifications/subscriptions/${encodeURIComponent(uuid)}`,
    );
  }
}
