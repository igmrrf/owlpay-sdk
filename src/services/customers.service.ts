import type {
  AnswerRfiRequest,
  CreateCustomerRequest,
  Customer,
  CustomerAgreementLinkRequest,
  CustomerAgreementLinkResponse,
  CustomerResponse,
  DeleteCustomerResponse,
  ListCustomersParams,
  Paginated,
  RfiResponse,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';
import { collectAll, paginate, toQueryParams } from '../pagination.ts';
import { rfiForm } from '../rfi-form.ts';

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

  /**
   * Get the open request for information (RFI) of a customer. An open RFI sets the customer's `state` to
   * `update_required` and sends the `customer.rfi.raised` webhook.
   *
   * Throws an `OwlPayAPIError` with code `2001` when the customer has no open RFI.
   */
  getRfi(customerUuid: string): Promise<RfiResponse> {
    return this.client.get<RfiResponse>(`/api/v1/customers/${encodeURIComponent(customerUuid)}/rfi`);
  }

  /**
   * Answer the open RFI of a customer. This works only once per RFI, so send every answer and file in one call.
   *
   * Harbor rejects bad answers with `422`: code `2005`, or `9924` from its review service. The reasons are in `details`
   * of the error `body`, by question `key`. It answers `409` when the RFI was already answered or is in
   * `requires_manual_review`, and `400` when its verification service failed or the RFI is not pending anymore: call
   * {@link getRfi} to see the current state.
   *
   * @remarks Sources disagree: the API reference also lists a JSON body for text answers, but its description and the
   * Harbor guide ask for `multipart/form-data`. The SDK always sends that.
   * @example
   * await sdk.customers.answerRfi(customerUuid, {
   *   answers: { '1': 'Personal savings', '3': 'SALARY' },
   *   files: { '2': [{ file: await readFile('statement.pdf'), fileName: 'statement.pdf' }] },
   * });
   */
  async answerRfi(customerUuid: string, req: AnswerRfiRequest, idempotencyKey?: string): Promise<RfiResponse> {
    return this.client.post<RfiResponse>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/rfi/answer`,
      rfiForm(req),
      idempotencyKey ? { idempotencyKey } : {},
    );
  }
}
