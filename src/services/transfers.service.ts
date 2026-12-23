import type {
  AnswerRfiRequest,
  BroadcastGaslessRequest,
  BroadcastGaslessResponse,
  CancelledTransfer,
  CreateTransferRequest,
  DepositSetting,
  GaslessSigningInstructions,
  JsonSchema,
  ListTransfersParams,
  Paginated,
  RfiResponse,
  RtpSupport,
  SupportedChains,
  Transfer,
  TransferDocumentsResponse,
  TransferPayment,
  TransferRefund,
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

  /**
   * Cancel an off-ramp or swap transfer that has not received any funds. This cannot be undone. Cancelling a transfer
   * that is already cancelled returns it unchanged.
   *
   * **Warning:** OwlPay stops watching the deposit address. Funds sent there afterwards are not detected or credited,
   * and only OwlPay support can recover them.
   *
   * When the transfer cannot be cancelled, this throws an `OwlPayAPIError`: code `3100` (no longer waiting for funds),
   * `3101` (not an off-ramp or swap), `3102` (funds already received) or `3103` (it changed during the call). With code
   * `3104` or `3105` the transfer was not cancelled: try again, with a new key if you passed one.
   */
  cancel(transferUuid: string, idempotencyKey?: string): Promise<{ data: CancelledTransfer }> {
    return this.client.post<{ data: CancelledTransfer }>(
      `/api/v2/transfers/${encodeURIComponent(transferUuid)}/cancel`,
      undefined,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /**
   * Get a new link for the recipient to bind the debit card of an off-ramp payout. The old link stops working at once.
   * You must send the new one to the recipient. Limited to one per transfer every 5 minutes.
   */
  reissueCardBinding(transferUuid: string, idempotencyKey?: string): Promise<{ data: { card_binding_url: string } }> {
    return this.client.post<{ data: { card_binding_url: string } }>(
      `/api/v2/transfers/${encodeURIComponent(transferUuid)}/card-binding/reissue`,
      undefined,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /**
   * List the payments of a transfer. Not paginated. An on-ramp can have several, one for each partial wire.
   * @example
   * const { data: payments } = await sdk.transfers.listPayments(transferUuid);
   * for (const payment of payments) {
   *   console.log(payment.amount, payment.type === 'crypto' ? payment.tx_hash : payment.imad);
   * }
   */
  listPayments(transferUuid: string): Promise<{ data: TransferPayment[] }> {
    return this.client.get<{ data: TransferPayment[] }>(
      `/api/v2/transfers/${encodeURIComponent(transferUuid)}/payments`,
    );
  }

  /** List the refunds of a transfer. Not paginated. Only OwlPay Support can start a refund. */
  listRefunds(transferUuid: string): Promise<{ data: TransferRefund[] }> {
    return this.client.get<{ data: TransferRefund[] }>(`/api/v2/transfers/${encodeURIComponent(transferUuid)}/refunds`);
  }

  /**
   * Download the payment confirmation of a completed transfer, as the bytes of a PDF. Harbor generates it again on each
   * call.
   *
   * Throws an `OwlPayAPIError` with status `422` when the transfer is not completed (`errorType`
   * `transfer.not_completed`) or has no confirmation (`transfer.payment_confirmation_unavailable`).
   *
   * @remarks Sources disagree: the API reference declares the response as `text/plain`, but describes a PDF file.
   * @example
   * await writeFile('confirmation.pdf', await sdk.transfers.getPaymentConfirmation(transferUuid));
   */
  getPaymentConfirmation(transferUuid: string): Promise<Uint8Array> {
    return this.client.request(
      'GET',
      `/api/v2/transfers/${encodeURIComponent(transferUuid)}/payment-confirmation`,
      undefined,
      { responseType: 'bytes' },
    );
  }

  /**
   * Get what the customer's wallet must sign to pay an off-ramp without holding gas. Send the result with
   * {@link broadcastGasless}.
   *
   * Only for transfers quoted with `gas_fee_payer: 'owlpay'` that still wait for their payment. Throws an
   * `OwlPayAPIError` with code `3088` when gasless off-ramp is not enabled for your application, or `3092` when the
   * payment was already broadcast.
   */
  getGaslessSigningInstructions(transferUuid: string): Promise<{ data: GaslessSigningInstructions }> {
    return this.client.get<{ data: GaslessSigningInstructions }>(
      `/api/v2/transfers/${encodeURIComponent(transferUuid)}/gasless/signing_instructions`,
    );
  }

  /**
   * Broadcast the payment that the customer's wallet signed. **This moves money.** OwlPay pays the gas.
   *
   * Ask the customer to sign again only after a `422` with code `3097`: nothing was sent. Broadcast the new signature
   * with a new `idempotencyKey` (or none), because Harbor answers a repeated key with the original response.
   *
   * In every other unclear case, do not sign again and follow the status of the transfer:
   * - The response has a `message`: the outcome is not known yet.
   * - Code `3092` (status `409`): a broadcast was already made.
   * - A timeout, a network error, a `5xx` or code `2004`: the payment may have been broadcast.
   */
  broadcastGasless(
    transferUuid: string,
    req: BroadcastGaslessRequest,
    idempotencyKey?: string,
  ): Promise<BroadcastGaslessResponse> {
    return this.client.post<BroadcastGaslessResponse>(
      `/api/v2/transfers/${encodeURIComponent(transferUuid)}/gasless/broadcast`,
      req,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /** List the on-ramp routes enabled for your application, with their minimum and maximum amounts. */
  getDepositSettings(): Promise<{ data: DepositSetting[] }> {
    return this.client.get<{ data: DepositSetting[] }>('/api/v2/transfers/deposit_settings');
  }

  /** List the chains that off-ramp (`withdraw`) and on-ramp (`deposit`) transfers support. */
  getSupportedChains(): Promise<{ data: SupportedChains }> {
    return this.client.get<{ data: SupportedChains }>('/api/v2/transfers/supported_chains');
  }

  /** Get the JSON Schema (Draft 2020-12) of the Travel Rule fields that a transfer needs. */
  getTravelRule(): Promise<{ data: { travel_rule: JsonSchema } }> {
    return this.client.get<{ data: { travel_rule: JsonSchema } }>('/api/v2/transfers/travel_rule');
  }

  /**
   * Check whether a bank supports Real-Time Payments (RTP).
   * @param routingNumber - ABA routing number.
   */
  checkRtpSupport(routingNumber: string, idempotencyKey?: string): Promise<{ data: RtpSupport }> {
    return this.client.post<{ data: RtpSupport }>(
      '/api/v2/transfers/rtp/check',
      { routing_number: routingNumber },
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /**
   * Skip the bank settlement of an ACH pull on-ramp (sandbox only; throws in production). The transfer moves from
   * `sub_status` `awaiting_settlement` to `pending_harbor`. Debit card payments settle by themselves in the sandbox.
   *
   * Throws an `OwlPayAPIError` with code `3011` when the transfer is not waiting for settlement.
   */
  simulateSettled(transferUuid: string, idempotencyKey?: string): Promise<{ message: string; data: null }> {
    if (this.client.environment === 'production') {
      throw new Error('simulateSettled is only available in the sandbox environment');
    }
    return this.client.post<{ message: string; data: null }>(
      `/api/v1/transfers/${encodeURIComponent(transferUuid)}/simulate-settled`,
      undefined,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }
}
