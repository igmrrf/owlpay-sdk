import type {
  CustomerDocument,
  CustomerDocumentResponse,
  DocumentTypesResponse,
  ListDocumentsParams,
  Paginated,
  UploadDocumentRequest,
} from '../types.ts';
import type { OwlPayClient } from '../client.ts';
import { appendFile } from '../file-input.ts';
import { collectAll, paginate, toQueryParams } from '../pagination.ts';

/**
 * Supporting documents of a customer. Upload a document first, then attach it to a transfer: send its `id` in
 * `compliance_document_ids` to `transfers.create`, or call `transfers.attachDocuments`.
 */
export class DocumentsService {
  constructor(private client: OwlPayClient) {}

  /** The document types a customer can upload, and the current file limits. */
  types(): Promise<DocumentTypesResponse> {
    return this.client.get<DocumentTypesResponse>('/api/v1/customers/document-types');
  }

  /**
   * Upload a document. It expires 7 days later.
   *
   * The SDK checks only that the file has a name. Harbor checks everything else and rejects a bad file with `422`
   * (code `2005`): PDF, JPG or PNG, up to 8 MB, images at least 100 KB. Read the live limits from {@link types}.
   * @example
   * const { data: document } = await sdk.documents.upload(customerUuid, {
   *   file: await readFile('invoice.pdf'),
   *   fileName: 'invoice.pdf',
   *   document_type: 'INVOICE',
   * });
   */
  async upload(
    customerUuid: string,
    req: UploadDocumentRequest,
    idempotencyKey?: string,
  ): Promise<CustomerDocumentResponse> {
    const form = new FormData();
    form.append('document_type', req.document_type);
    // A form field cannot hold null: FormData would send the text "null".
    if (req.description !== undefined && req.description !== null) form.append('description', req.description);
    appendFile(form, 'file', req.file, req.fileName);
    return this.client.post<CustomerDocumentResponse>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/documents`,
      form,
      idempotencyKey ? { idempotencyKey } : {},
    );
  }

  /**
   * List one page of a customer's documents, newest first. Page size is set by the server.
   *
   * An expired document stays listed only while a transfer it is attached to is in progress. After that, Harbor deletes
   * the file.
   * @example
   * const { data, links, meta } = await sdk.documents.list(customerUuid, { document_type: 'INVOICE' });
   */
  list(customerUuid: string, params?: ListDocumentsParams): Promise<Paginated<CustomerDocument>> {
    return this.client.get<Paginated<CustomerDocument>>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/documents`,
      toQueryParams(params),
    );
  }

  /**
   * Iterate over every document matching `params`, fetching pages on demand.
   * Starts at `params.page` (default 1). API errors are thrown from the loop.
   * @example
   * for await (const document of sdk.documents.iterate(customerUuid)) { ... }
   */
  iterate(customerUuid: string, params?: ListDocumentsParams): AsyncGenerator<CustomerDocument, void, undefined> {
    return paginate<CustomerDocument, ListDocumentsParams>((p) => this.list(customerUuid, p), params);
  }

  /** Fetch every document matching `params` into one array. Use `iterate` for large lists. */
  listAll(customerUuid: string, params?: ListDocumentsParams): Promise<CustomerDocument[]> {
    return collectAll(this.iterate(customerUuid, params));
  }

  /** Delete a document. Harbor rejects this with `422` once the document has been submitted for review. */
  delete(customerUuid: string, documentId: string): Promise<void> {
    return this.client.delete<void>(
      `/api/v1/customers/${encodeURIComponent(customerUuid)}/documents/${encodeURIComponent(documentId)}`,
    );
  }
}
