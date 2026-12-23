import type {
  CreateCustomerRequest,
  Customer,
  CustomerAgreementLinkRequest,
  CustomerAgreementLinkResponse,
  CustomerResponse,
  DeleteCustomerResponse,
  ListCustomersParams,
  Paginated,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';
import { collectAll, paginate, toQueryParams } from '../pagination.ts';

export class CustomersService {
  constructor(private client: OwlPayClient) {}

  create(req: CreateCustomerRequest, idempotencyKey?: string): Promise<CustomerResponse> {
    return this.client.post<CustomerResponse>('/api/v1/customers', req, idempotencyKey ? { idempotencyKey } : {});
  }

  get(uuid: string): Promise<CustomerResponse> {
    return this.client.get<CustomerResponse>(`/api/v1/customers/${encodeURIComponent(uuid)}`);
  }

  /**
   * List one page of customers, newest first. Page size is set by the server.
   * @example
   * const { data, links, meta } = await sdk.customers.list({ type: 'business', page: 2 });
   */
  list(params?: ListCustomersParams): Promise<Paginated<Customer>> {
    return this.client.get<Paginated<Customer>>('/api/v1/customers', toQueryParams(params));
  }

  /**
   * Iterate over every customer matching `params`, fetching pages on demand.
   * Starts at `params.page` (default 1). API errors are thrown from the loop.
   * @example
   * for await (const customer of sdk.customers.iterate({ status: 'verified' })) { ... }
   */
  iterate(params?: ListCustomersParams): AsyncGenerator<Customer, void, undefined> {
    return paginate<Customer, ListCustomersParams>((p) => this.list(p), params);
  }

  /** Fetch every customer matching `params` into one array. Use `iterate` for large lists. */
  listAll(params?: ListCustomersParams): Promise<Customer[]> {
    return collectAll(this.iterate(params));
  }

  /**
   * Delete a customer. This cannot be undone; later requests for the customer return 404.
   */
  delete(uuid: string): Promise<DeleteCustomerResponse> {
    return this.client.delete<DeleteCustomerResponse>(`/api/v1/customers/${encodeURIComponent(uuid)}`);
  }

  /**
   * Create a new agreement link for a customer (each call returns a new link).
   * @param req - Optional `redirect_url` for after the customer accepts.
   */
  getAgreementLink(
    uuid: string,
    req: CustomerAgreementLinkRequest = {},
    idempotencyKey?: string,
  ): Promise<CustomerAgreementLinkResponse> {
    return this.client.post<CustomerAgreementLinkResponse>(
      `/api/v1/customers/${encodeURIComponent(uuid)}/agreement_link`,
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }
}
