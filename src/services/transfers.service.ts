import type {
  AnswerRfiRequest,
  CreateTransferRequest,
  ListTransfersParams,
  Paginated,
  RfiResponse,
  Transfer,
  TransferDocumentsResponse,
  TransferResponse,
  WithdrawalSetting,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';
import { collectAll, paginate, toQueryParams } from '../pagination.ts';
import { hasRfiFiles, rfiForm } from '../rfi-form.ts';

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

  /**
   * Attach uploaded documents to an existing transfer. The response lists every document now attached to it.
   *
   * Harbor rejects this with `422` (code `2005`) once the transfer has finished, and for a document that has expired or
   * belongs to another customer. The keys of `errors` give the array position, such as `compliance_document_ids.1`.
   * @param documentIds - 1 to 20 document IDs (`doc_...`). IDs that are already attached are ignored.
   */
  attachDocuments(
    transferUuid: string,
    documentIds: string[],
    idempotencyKey?: string,
  ): Promise<TransferDocumentsResponse> {
    return this.client.post<TransferDocumentsResponse>(
      `/api/v2/transfers/${encodeURIComponent(transferUuid)}/documents`,
      { compliance_document_ids: documentIds },
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /** List every document attached to a transfer, oldest attachment first. Not paginated. */
  listDocuments(transferUuid: string): Promise<TransferDocumentsResponse> {
    return this.client.get<TransferDocumentsResponse>(
      `/api/v2/transfers/${encodeURIComponent(transferUuid)}/documents`,
    );
  }

  /**
   * Get the open request for information (RFI) of a transfer. The transfer stops in `request_for_information` until it is
   * answered. A `cpn` RFI must be answered before its `expire_date`, or Harbor rejects the transfer.
   *
   * Throws an `OwlPayAPIError` with code `2001` when the transfer has no open RFI.
   */
  getRfi(transferUuid: string): Promise<RfiResponse> {
    return this.client.get<RfiResponse>(`/api/v2/transfers/${encodeURIComponent(transferUuid)}/rfi`);
  }

  /**
   * Answer the open RFI of a transfer. This works only once per RFI, so send every answer and file in one call. Sent as
   * JSON, or as `multipart/form-data` when there are files.
   *
   * For a `cpn` RFI, pass one file per question and no array. Harbor rejects bad answers with `422`: the reasons are in
   * `errors`, or in `details` of the error `body`. It answers `409` when the RFI was already answered or is in
   * `requires_manual_review`.
   * @example
   * await sdk.transfers.answerRfi(transferUuid, {
   *   answers: { SOURCE_OF_FUNDS: 'Business revenue' },
   *   files: { PROOF_OF_FUNDS: { file: await readFile('proof.pdf'), fileName: 'proof.pdf' } },
   * });
   */
  async answerRfi(transferUuid: string, req: AnswerRfiRequest, idempotencyKey?: string): Promise<RfiResponse> {
    return this.client.post<RfiResponse>(
      `/api/v2/transfers/${encodeURIComponent(transferUuid)}/rfi/answer`,
      hasRfiFiles(req) ? rfiForm(req) : { answers: req.answers ?? {} },
      idempotencyKey ? { idempotencyKey } : {},
    );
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
