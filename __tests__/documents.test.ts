// Requests go to a real local HTTP server, so the assertions see what is on the wire.
// Lines marked @ts-expect-error are checked by `tsc --noEmit`.
import { describe, test, expect, beforeAll, beforeEach, afterAll } from 'bun:test';
import { createServer } from 'node:http';
import type { IncomingHttpHeaders, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createOwlPaySDK, DocumentsService, OwlPayAPIError, OwlPayClient, TransfersService } from '../src/index.ts';
import type {
  CustomerDocument,
  CustomerDocumentResponse,
  DocumentTypesResponse,
  ListDocumentsParams,
  Paginated,
  TransferDocumentsResponse,
  UploadDocumentRequest,
} from '../src/index.ts';

interface Received {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: Uint8Array<ArrayBuffer>;
}

interface Reply {
  status: number;
  body?: unknown;
}

/** Every byte value, CRLF and a boundary look-alike: none of it survives a text round trip. */
const BYTES = new Uint8Array([...Array(256).keys(), 13, 10, 45, 45, 13, 10, 0xff, 0xfe, 0xc3, 0x28]);
const DOC_ID = 'doc_ywmQkiIckmGqf7yAnx8Q81UgOq5wBNLRXGSj2rE4';

// The documented example responses.
const DOCUMENT: CustomerDocument = {
  id: DOC_ID,
  document_type: 'INVOICE',
  description: null,
  file_name: 'invoice-2026-10.pdf',
  mime_type: 'application/pdf',
  size: 482304,
  expires_at: '2026-11-26T03:22:32+00:00',
  is_expired: false,
  transfers: [],
  created_at: '2026-11-19T03:22:32+00:00',
};
const UPLOADED: CustomerDocumentResponse = { data: DOCUMENT };
const ATTACHED: TransferDocumentsResponse = { data: [{ ...DOCUMENT, transfers: ['transfer_1234567890'] }] };
const TYPES: DocumentTypesResponse = {
  data: {
    document_types: [
      { value: 'INVOICE', label: 'Invoice', transaction_scoped: true, requires_description: false },
      { value: 'ID_DOCUMENT', label: 'Passport / ID card', transaction_scoped: false, requires_description: false },
      {
        value: 'ADDITIONAL_DOCUMENTS',
        label: 'Other supporting documents',
        transaction_scoped: false,
        requires_description: true,
      },
    ],
    limits: {
      allowed_extensions: ['pdf', 'jpg', 'jpeg', 'png'],
      max_file_size_bytes: 8388608,
      min_image_size_bytes: 102400,
      max_description_length: 500,
      max_files_per_type_per_transfer: 8,
      max_documents_per_transfer: 20,
      expires_after_days: 7,
    },
  },
};

let server: Server;
let baseURL: string;
let received: Received[];
let replies: Reply[];
let documents: DocumentsService;
let transfers: TransfersService;

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    received.push({
      method: req.method!,
      url: req.url!,
      headers: req.headers,
      body: new Uint8Array(Buffer.concat(chunks)),
    });
    const { status, body } = replies[received.length - 1] ?? { status: 418, body: { message: 'unexpected request' } };
    if (body === undefined) res.writeHead(status, { 'Retry-After': '0' }).end();
    else res.writeHead(status, { 'Content-Type': 'application/json', 'Retry-After': '0' }).end(JSON.stringify(body));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server.closeAllConnections();
  server.close();
});

beforeEach(() => {
  received = [];
  replies = [];
  const client = new OwlPayClient('test-key', 'sandbox', { maxRetries: 1 });
  Object.assign(client, { baseURL });
  documents = new DocumentsService(client);
  transfers = new TransfersService(client);
});

const parseForm = ({ headers, body }: Received): Promise<FormData> =>
  new Response(body, { headers: { 'Content-Type': headers['content-type']! } }).formData() as Promise<FormData>;

const parseJson = ({ body }: Received): unknown => JSON.parse(new TextDecoder().decode(body));

async function apiError(promise: Promise<unknown>): Promise<OwlPayAPIError> {
  const err = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(err).toBeInstanceOf(OwlPayAPIError);
  return err as OwlPayAPIError;
}

function page(ids: string[], current: number, last: number): Paginated<CustomerDocument> {
  const path = 'https://harbor-sandbox.owlpay.com/api/v1/customers/cus_1234567890/documents';
  return {
    data: ids.map((id) => ({ ...DOCUMENT, id })),
    links: {
      first: `${path}?page=1`,
      last: `${path}?page=${last}`,
      prev: current > 1 ? `${path}?page=${current - 1}` : null,
      next: current < last ? `${path}?page=${current + 1}` : null,
    },
    meta: { current_page: current, from: 1, last_page: last, path, per_page: 15, to: ids.length, total: 3 },
  };
}

describe('documents.types()', () => {
  test('GETs the types and limits', async () => {
    replies = [{ status: 200, body: TYPES }];
    expect(await documents.types()).toEqual(TYPES);
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ method: 'GET', url: '/api/v1/customers/document-types' });
  });
});

describe('documents.upload()', () => {
  test('sends multipart with only the documented fields, the file name and the exact bytes', async () => {
    replies = [{ status: 201, body: UPLOADED }];

    const result = await documents.upload(
      'cus_1234567890',
      { file: BYTES, fileName: 'payroll é.pdf', document_type: 'ADDITIONAL_DOCUMENTS', description: 'October payroll' },
      'my-key',
    );

    expect(result).toEqual(UPLOADED);
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ method: 'POST', url: '/api/v1/customers/cus_1234567890/documents' });
    const { headers } = received[0]!;
    expect(headers['content-type']).toMatch(/^multipart\/form-data; ?boundary=.+/);
    expect(headers['x-idempotency-key']).toBe('my-key');

    const form = await parseForm(received[0]!);
    expect([...form.keys()].sort()).toEqual(['description', 'document_type', 'file']);
    expect(form.get('document_type')).toBe('ADDITIONAL_DOCUMENTS');
    expect(form.get('description')).toBe('October payroll');
    const file = form.get('file') as File;
    expect(file.name).toBe('payroll é.pdf');
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(BYTES);
  });

  const names: [string, UploadDocumentRequest, string][] = [
    ['the name of a File', { file: new File([BYTES], 'own.pdf'), document_type: 'INVOICE' }, 'own.pdf'],
    ['fileName over the name of a File', { file: new File([BYTES], 'own.pdf'), fileName: 'new.pdf', document_type: 'INVOICE' }, 'new.pdf'],
    ['fileName for a Blob', { file: new Blob([BYTES]), fileName: 'blob.pdf', document_type: 'INVOICE' }, 'blob.pdf'],
    ['fileName for an ArrayBuffer', { file: BYTES.buffer, fileName: 'buffer.pdf', document_type: 'INVOICE' }, 'buffer.pdf'],
  ];
  test.each(names)('uses %s', async (_label, req, expected) => {
    replies = [{ status: 201, body: UPLOADED }];
    await documents.upload('cus_1', req);
    const file = (await parseForm(received[0]!)).get('file') as File;
    expect(file.name).toBe(expected);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(BYTES);
  });

  test.each([undefined, null])('leaves out the description field when it is %p', async (description) => {
    replies = [{ status: 201, body: UPLOADED }];
    await documents.upload('cus_1', { file: BYTES, fileName: 'a.pdf', document_type: 'INVOICE', description });
    expect([...(await parseForm(received[0]!)).keys()].sort()).toEqual(['document_type', 'file']);
  });

  test('rejects without sending anything when the file has no name', async () => {
    for (const file of [BYTES, BYTES.buffer, new Blob([BYTES])]) {
      await expect(documents.upload('cus_1', { file, document_type: 'INVOICE' })).rejects.toThrow(
        'fileName is required for "file"',
      );
    }
    expect(received).toHaveLength(0);
  });

  test('validates nothing else: a missing description and an odd file are left to the API', async () => {
    replies = [{ status: 201, body: UPLOADED }];
    await documents.upload('cus_1', {
      file: new Uint8Array(0),
      fileName: 'notes.txt',
      document_type: 'ADDITIONAL_DOCUMENTS',
    });
    expect(received).toHaveLength(1);
  });

  test('a retry resends the whole form with the same generated key', async () => {
    replies = [{ status: 500, body: { message: 'boom' } }, { status: 201, body: UPLOADED }];
    await documents.upload('cus_1', { file: BYTES, fileName: 'a.pdf', document_type: 'INVOICE' });
    expect(received).toHaveLength(2);
    for (const request of received) {
      const file = (await parseForm(request)).get('file') as File;
      expect(new Uint8Array(await file.arrayBuffer())).toEqual(BYTES);
    }
    const keys = received.map(({ headers }) => headers['x-idempotency-key']);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
  });

  test('a rejected file throws OwlPayAPIError with the errors of the file field', async () => {
    const message = 'This image is too small to read. Upload a clearer scan or photo (at least 100 KB).';
    replies = [
      {
        status: 422,
        body: { message, error: message, code: 2005, error_type: 'general.validation_error', errors: { file: [message] } },
      },
    ];
    const err = await apiError(documents.upload('cus_1', { file: BYTES, fileName: 'a.png', document_type: 'INVOICE' }));
    expect(err).toMatchObject({ status: 422, code: 2005, errors: { file: [message] } });
    expect(received).toHaveLength(1);
  });
});

describe('documents.list() / iterate() / listAll()', () => {
  test('list() sends the filters and returns the envelope as sent', async () => {
    const body = page([DOC_ID], 1, 1);
    replies = [{ status: 200, body }];
    const result = await documents.list('cus_1234567890', {
      document_type: 'INVOICE',
      transfer_id: 'transfer_1234567890',
      page: 1,
    });
    expect(result).toEqual(body);
    const url = new URL(received[0]!.url, baseURL);
    expect(received[0]!.method).toBe('GET');
    expect(url.pathname).toBe('/api/v1/customers/cus_1234567890/documents');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      document_type: 'INVOICE',
      transfer_id: 'transfer_1234567890',
      page: '1',
    });
  });

  test('list() without filters sends no query string', async () => {
    replies = [{ status: 200, body: page([], 1, 1) }];
    await documents.list('cus_1', { document_type: undefined });
    expect(received[0]!.url).toBe('/api/v1/customers/cus_1/documents');
  });

  test('listAll() walks every page and keeps the customer and the filters', async () => {
    replies = [
      { status: 200, body: page(['doc_1', 'doc_2'], 1, 2) },
      { status: 200, body: page(['doc_3'], 2, 2) },
    ];
    const all = await documents.listAll('cus_1', { document_type: 'CONTRACT' });
    expect(all.map(({ id }) => id)).toEqual(['doc_1', 'doc_2', 'doc_3']);
    expect(received.map(({ url }) => url)).toEqual([
      '/api/v1/customers/cus_1/documents?document_type=CONTRACT&page=1',
      '/api/v1/customers/cus_1/documents?document_type=CONTRACT&page=2',
    ]);
  });

  test('iterate() fetches only the pages that are consumed', async () => {
    replies = [{ status: 200, body: page(['doc_1', 'doc_2'], 1, 2) }];
    for await (const document of documents.iterate('cus_1')) {
      expect(document.id).toBe('doc_1');
      break;
    }
    expect(received).toHaveLength(1);
  });
});

describe('documents.delete()', () => {
  test('resolves to undefined on an empty 204', async () => {
    replies = [{ status: 204 }];
    expect(await documents.delete('cus_1234567890', 'doc_1234567890')).toBeUndefined();
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({
      method: 'DELETE',
      url: '/api/v1/customers/cus_1234567890/documents/doc_1234567890',
    });
    expect(received[0]!.body).toHaveLength(0);
  });

  test('throws when the document was already submitted for review', async () => {
    const message = 'This document has already been submitted for review and cannot be deleted.';
    replies = [{ status: 422, body: { message, code: 2005, errors: { document: [message] } } }];
    const err = await apiError(documents.delete('cus_1', 'doc_1'));
    expect(err).toMatchObject({ status: 422, code: 2005, errors: { document: [message] } });
  });
});

describe('transfers.attachDocuments() / listDocuments()', () => {
  test('attachDocuments() POSTs the IDs as compliance_document_ids', async () => {
    replies = [{ status: 200, body: ATTACHED }];
    expect(await transfers.attachDocuments('transfer_1234567890', [DOC_ID], 'my-key')).toEqual(ATTACHED);
    expect(received[0]).toMatchObject({ method: 'POST', url: '/api/v2/transfers/transfer_1234567890/documents' });
    expect(received[0]!.headers['x-idempotency-key']).toBe('my-key');
    expect(parseJson(received[0]!)).toEqual({ compliance_document_ids: [DOC_ID] });
  });

  test('attachDocuments() generates a key when none is given', async () => {
    replies = [{ status: 200, body: ATTACHED }];
    await transfers.attachDocuments('transfer_1', [DOC_ID]);
    expect(received[0]!.headers['x-idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
  });

  test('attachDocuments() reports which ID was rejected', async () => {
    const errors = { 'compliance_document_ids.1': ['Document not found for this customer.'] };
    replies = [{ status: 422, body: { message: 'Document not found for this customer.', code: 2005, errors } }];
    const err = await apiError(transfers.attachDocuments('transfer_1', [DOC_ID, 'doc_x']));
    expect(err).toMatchObject({ status: 422, code: 2005, errors });
  });

  test('listDocuments() GETs the documents of the transfer', async () => {
    replies = [{ status: 200, body: ATTACHED }];
    expect(await transfers.listDocuments('transfer_1234567890')).toEqual(ATTACHED);
    expect(received[0]).toMatchObject({ method: 'GET', url: '/api/v2/transfers/transfer_1234567890/documents' });
  });
});

test('path parameters are encoded', async () => {
  replies = [
    { status: 201, body: UPLOADED },
    { status: 200, body: page([], 1, 1) },
    { status: 204 },
    { status: 200, body: ATTACHED },
    { status: 200, body: ATTACHED },
  ];
  await documents.upload('a/b?c', { file: BYTES, fileName: 'a.pdf', document_type: 'INVOICE' });
  await documents.list('a/b?c');
  await documents.delete('a/b?c', 'd/e#f');
  await transfers.attachDocuments('a/b?c', []);
  await transfers.listDocuments('a/b?c');
  expect(received.map(({ url }) => url)).toEqual([
    '/api/v1/customers/a%2Fb%3Fc/documents',
    '/api/v1/customers/a%2Fb%3Fc/documents',
    '/api/v1/customers/a%2Fb%3Fc/documents/d%2Fe%23f',
    '/api/v2/transfers/a%2Fb%3Fc/documents',
    '/api/v2/transfers/a%2Fb%3Fc/documents',
  ]);
});

test('wrong shapes are rejected (type level)', () => {
  const upload = (_req: UploadDocumentRequest) => {};
  const filter = (_params: ListDocumentsParams) => {};
  upload({ file: BYTES, document_type: 'A_FUTURE_TYPE' });
  // @ts-expect-error file is required
  upload({ document_type: 'INVOICE' });
  // @ts-expect-error document_type is required
  upload({ file: BYTES });
  // @ts-expect-error file paths are not accepted
  upload({ file: 'invoice.pdf', document_type: 'INVOICE' });
  // @ts-expect-error the page size is set by the server
  filter({ per_page: 50 });
  // @ts-expect-error description can be null
  const description: string = DOCUMENT.description;
  expect(description).toBeNull();
});

test('the service is reachable from createOwlPaySDK', () => {
  expect(createOwlPaySDK('test-key').documents).toBeInstanceOf(DocumentsService);
});
