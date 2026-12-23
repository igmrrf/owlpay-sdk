// Requests go to a real local HTTP server, so the assertions see what is on the wire.
// Lines marked @ts-expect-error are checked by `tsc --noEmit`.
import { describe, test, expect, beforeAll, beforeEach, afterAll } from 'bun:test';
import { createServer } from 'node:http';
import type { IncomingHttpHeaders, Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createOwlPaySDK, OwlPayAPIError } from '../src/index.ts';
import type { AnswerRfiRequest, OwlPaySDK, Rfi, RfiQuestion, RfiResponse } from '../src/index.ts';

interface Received {
  method: string;
  url: string;
  headers: IncomingHttpHeaders;
  body: Uint8Array<ArrayBuffer>;
}

/** Every byte value, CRLF and a boundary look-alike: none of it survives a text round trip. */
const BYTES = new Uint8Array([...Array(256).keys(), 13, 10, 45, 45, 13, 10, 0xff, 0xfe, 0xc3, 0x28]);

// The documented example responses.
const CUSTOMER_RFI: Rfi = {
  type: 'general',
  status: 'pending',
  level: null,
  expire_date: null,
  description: 'We need more information about your account activity.',
  questions: [
    {
      key: '1',
      label: 'What is the purpose of this account?',
      type: 'short_answer',
      required: true,
      options: null,
      limit: { length: { min: 1, max: 2048 } },
    },
    {
      key: '2',
      label: 'Upload a recent bank statement',
      type: 'file',
      required: true,
      options: null,
      limit: { count: { min: 1, max: 6 }, size: { min: 100, max: 8192 }, acceptType: ['jpg', 'png', 'pdf'] },
    },
    {
      key: '3',
      label: 'Source of income',
      type: 'select',
      required: true,
      options: [
        { label: 'Salary', value: 'SALARY' },
        { label: 'Investment', value: 'INVEST' },
      ],
      limit: [],
    },
  ],
  answers: null,
};
const CUSTOMER_PENDING: RfiResponse = { data: CUSTOMER_RFI };
const CUSTOMER_MANUAL_REVIEW: RfiResponse = {
  data: {
    type: 'general',
    status: 'requires_manual_review',
    level: null,
    expire_date: null,
    description: null,
    questions: [],
    answers: null,
  },
};
const CUSTOMER_ANSWERED: RfiResponse = {
  data: {
    ...CUSTOMER_RFI,
    status: 'answered',
    answers: {
      '1': 'Personal savings',
      '2': [
        { original_name: 'statement-january.pdf', size: 204800, mime: 'application/pdf' },
        { original_name: 'statement-february.pdf', size: 198000, mime: 'application/pdf' },
      ],
      '3': 'SALARY',
    },
  },
};
const TRANSFER_RFI: Rfi = {
  type: 'cpn',
  status: 'pending',
  level: 2,
  expire_date: '2026-09-20T00:00:00+00:00',
  description: 'Please provide additional documentation to support this transaction.',
  questions: [
    { key: 'SOURCE_OF_FUNDS', label: 'Source of Funds', type: 'short_answer', required: true, options: null, limit: [] },
    { key: 'PROOF_OF_FUNDS', label: 'Proof of Funds', type: 'file', required: true, options: null, limit: [] },
  ],
  answers: null,
};
const TRANSFER_PENDING: RfiResponse = { data: TRANSFER_RFI };
const TRANSFER_ANSWERED: RfiResponse = {
  data: { ...TRANSFER_RFI, status: 'answered', answers: { SOURCE_OF_FUNDS: 'Business revenue' } },
};
// Questions as the guides show them: no `options`, no `size.min`, and `{}` for no limits.
const GUIDE_QUESTIONS: RfiQuestion[] = [
  { key: 'PROOF_OF_FUNDS', label: 'Proof of Funds', type: 'file', required: true, limit: {} },
  {
    key: '1',
    label: 'Proof of address',
    type: 'file',
    required: true,
    limit: { count: { min: 1, max: 6 }, size: { max: 8192 }, acceptType: ['jpg', 'png', 'pdf'] },
  },
];

let server: Server;
let baseURL: string;
let received: Received[];
let replies: { status: number; body: unknown }[];
let sdk: OwlPaySDK;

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
    res.writeHead(status, { 'Content-Type': 'application/json', 'Retry-After': '0' }).end(JSON.stringify(body));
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
  sdk = createOwlPaySDK('test-key', 'sandbox', { maxRetries: 1 });
  for (const service of [sdk.customers, sdk.transfers]) {
    Object.assign((service as unknown as { client: object }).client, { baseURL });
  }
});

const text = ({ body }: Received): string => new TextDecoder().decode(body);

/** Field names exactly as sent, in order. */
const fieldNames = (request: Received): string[] =>
  [...text(request).matchAll(/Content-Disposition: form-data; name="([^"]*)"/gi)].map((match) => match[1]!);

const parseForm = ({ headers, body }: Received): Promise<FormData> =>
  new Response(body, { headers: { 'Content-Type': headers['content-type']! } }).formData() as Promise<FormData>;

async function fileParts(request: Received, field: string): Promise<{ name: string; bytes: Uint8Array }[]> {
  const files = (await parseForm(request)).getAll(field) as File[];
  return Promise.all(files.map(async (file) => ({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) })));
}

async function apiError(promise: Promise<unknown>): Promise<OwlPayAPIError> {
  const err = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(err).toBeInstanceOf(OwlPayAPIError);
  return err as OwlPayAPIError;
}

const owners = [
  { owner: 'customers' as const, path: '/api/v1/customers', answered: CUSTOMER_ANSWERED },
  { owner: 'transfers' as const, path: '/api/v2/transfers', answered: TRANSFER_ANSWERED },
];

describe('getRfi()', () => {
  test.each([
    ['customers' as const, '/api/v1/customers/id_1/rfi', CUSTOMER_PENDING],
    ['customers' as const, '/api/v1/customers/id_1/rfi', CUSTOMER_MANUAL_REVIEW],
    ['transfers' as const, '/api/v2/transfers/id_1/rfi', TRANSFER_PENDING],
  ])('%s: GETs %s and returns the envelope as sent', async (owner, url, body) => {
    replies = [{ status: 200, body }];
    expect(await sdk[owner].getRfi('id_1')).toEqual(body);
    expect(received).toHaveLength(1);
    expect(received[0]).toMatchObject({ method: 'GET', url });
    expect(received[0]!.body).toHaveLength(0);
    expect(received[0]!.headers['x-idempotency-key']).toBeUndefined();
  });

  test.each(owners)('$owner: no open RFI throws code 2001', async ({ owner }) => {
    const message = 'No open RFI.';
    replies = [{ status: 404, body: { message, error: message, code: 2001, error_type: 'general.resource_not_found' } }];
    expect(await apiError(sdk[owner].getRfi('id_1'))).toMatchObject({ status: 404, code: 2001, message });
    expect(received).toHaveLength(1);
  });
});

describe('answerRfi() with files, on both services', () => {
  test.each(owners)('$owner: sends every documented field name', async ({ owner, path, answered }) => {
    replies = [{ status: 200, body: answered }];
    const result = await sdk[owner].answerRfi(
      'id_1',
      {
        answers: { '1': 'Personal savings é', '3': ['GOODS', 'SERVICES'], '4': ['ONLY'] },
        files: {
          PROOF: { file: BYTES, fileName: 'proof é.pdf' },
          '2': [{ file: BYTES.buffer, fileName: 'january.pdf' }, new File([BYTES], 'february.pdf')],
          '5': [{ file: new Blob([BYTES]), fileName: 'single.pdf' }],
        },
      },
      'my-key',
    );

    expect(result).toEqual(answered);
    expect(received).toHaveLength(1);
    const request = received[0]!;
    expect(request).toMatchObject({ method: 'POST', url: `${path}/id_1/rfi/answer` });
    expect(request.headers['content-type']).toMatch(/^multipart\/form-data; ?boundary=.+/);
    expect(request.headers['x-idempotency-key']).toBe('my-key');
    expect(fieldNames(request).sort()).toEqual(
      [
        'answers[1]',
        'answers[3][]',
        'answers[3][]',
        'answers[4][]',
        'files[2][]',
        'files[2][]',
        'files[5][]',
        'files[PROOF]',
      ].sort(),
    );

    const form = await parseForm(request);
    expect(form.getAll('answers[1]')).toEqual(['Personal savings é']);
    expect(form.getAll('answers[3][]')).toEqual(['GOODS', 'SERVICES']);
    expect(form.getAll('answers[4][]')).toEqual(['ONLY']);
    expect(await fileParts(request, 'files[PROOF]')).toEqual([{ name: 'proof é.pdf', bytes: BYTES }]);
    expect(await fileParts(request, 'files[2][]')).toEqual([
      { name: 'january.pdf', bytes: BYTES },
      { name: 'february.pdf', bytes: BYTES },
    ]);
    expect(await fileParts(request, 'files[5][]')).toEqual([{ name: 'single.pdf', bytes: BYTES }]);
  });

  test.each(owners)('$owner: answers can be left out', async ({ owner, answered }) => {
    replies = [{ status: 200, body: answered }];
    await sdk[owner].answerRfi('id_1', { files: { A: new File([BYTES], 'a.pdf') } });
    expect(fieldNames(received[0]!)).toEqual(['files[A]']);
  });

  test.each(owners)('$owner: fileName wins over the name of a File', async ({ owner, answered }) => {
    replies = [{ status: 200, body: answered }];
    await sdk[owner].answerRfi('id_1', { files: { A: { file: new File([BYTES], 'own.pdf'), fileName: 'new.pdf' } } });
    expect((await fileParts(received[0]!, 'files[A]'))[0]!.name).toBe('new.pdf');
  });

  test.each(owners)('$owner: rejects without sending anything when a file has no name', async ({ owner }) => {
    for (const file of [BYTES, BYTES.buffer, new Blob([BYTES]), { file: BYTES }]) {
      await expect(sdk[owner].answerRfi('id_1', { files: { A: file } })).rejects.toThrow(
        'fileName is required for "files[A]"',
      );
      await expect(sdk[owner].answerRfi('id_1', { files: { A: [file] } })).rejects.toThrow(
        'fileName is required for "files[A][]"',
      );
    }
    expect(received).toHaveLength(0);
  });

  test.each(owners)('$owner: a missing value is left out, not sent as the text "undefined"', async ({ owner, answered }) => {
    replies = [{ status: 200, body: answered }];
    const answers = { '1': undefined, '2': null, '3': '' } as unknown as Record<string, string>;
    await sdk[owner].answerRfi('id_1', { answers, files: { A: new File([BYTES], 'a.pdf') } });
    expect(fieldNames(received[0]!).sort()).toEqual(['answers[3]', 'files[A]']);
  });

  test.each(owners)('$owner: a missing value in an answer array is left out too', async ({ owner, answered }) => {
    replies = [{ status: 200, body: answered }];
    const answers = { '1': [null, 'A', undefined, ''], '2': [null] } as unknown as Record<string, string[]>;
    await sdk[owner].answerRfi('id_1', { answers, files: { A: new File([BYTES], 'a.pdf') } });
    expect(fieldNames(received[0]!).sort()).toEqual(['answers[1][]', 'answers[1][]', 'files[A]']);
    expect((await parseForm(received[0]!)).getAll('answers[1][]')).toEqual(['A', '']);
  });

  // The error of `'file' in value` quotes the whole value on Node, so a base64 file or an ID number would reach logs.
  test.each(owners)('$owner: a file that is not an object is rejected by field name, without its value', async ({ owner }) => {
    for (const value of ['SECRET-123456789', 123456789, 123456789n, Symbol('SECRET'), true, null, undefined]) {
      for (const [files, field] of [
        [{ A: value }, 'files[A]'],
        [{ A: [value] }, 'files[A][]'],
      ] as const) {
        const req = { files } as unknown as AnswerRfiRequest;
        const err = await sdk[owner].answerRfi('id_1', req).then(
          () => undefined,
          (reason: unknown) => reason,
        );
        expect((err as Error).message).toBe(`fileName is required for "${field}": the file has no name of its own`);
      }
    }
    expect(received).toHaveLength(0);
  });

  test.each(owners)('$owner: a retry resends the whole form with the same generated key', async ({ owner, answered }) => {
    replies = [{ status: 500, body: { message: 'boom' } }, { status: 200, body: answered }];
    await sdk[owner].answerRfi('id_1', { answers: { '1': 'x' }, files: { '2': [new File([BYTES], 'a.pdf')] } });
    expect(received).toHaveLength(2);
    for (const request of received) {
      expect((await parseForm(request)).get('answers[1]')).toBe('x');
      expect(await fileParts(request, 'files[2][]')).toEqual([{ name: 'a.pdf', bytes: BYTES }]);
    }
    const keys = received.map(({ headers }) => headers['x-idempotency-key']);
    expect(keys[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(keys[1]).toBe(keys[0]);
  });
});

describe('answerRfi() without files', () => {
  test.each<[string, AnswerRfiRequest]>([
    ['no files', { answers: { '1': 'text', '2': ['A', 'B'] } }],
    ['empty files', { answers: { '1': 'text', '2': ['A', 'B'] }, files: {} }],
    ['an empty list of files', { answers: { '1': 'text', '2': ['A', 'B'] }, files: { '3': [] } }],
  ])('%s: a customer answer is multipart, a transfer answer is JSON', async (_label, req) => {
    replies = [
      { status: 200, body: CUSTOMER_ANSWERED },
      { status: 200, body: TRANSFER_ANSWERED },
    ];
    await sdk.customers.answerRfi('id_1', req);
    expect(await sdk.transfers.answerRfi('id_1', req, 'my-key')).toEqual(TRANSFER_ANSWERED);

    expect(received[0]!.headers['content-type']).toMatch(/^multipart\/form-data; ?boundary=.+/);
    expect(fieldNames(received[0]!)).toEqual(['answers[1]', 'answers[2][]', 'answers[2][]']);

    expect(received[1]).toMatchObject({ method: 'POST', url: '/api/v2/transfers/id_1/rfi/answer' });
    expect(received[1]!.headers['content-type']).toBe('application/json');
    expect(received[1]!.headers['x-idempotency-key']).toBe('my-key');
    expect(JSON.parse(text(received[1]!))).toEqual({ answers: { '1': 'text', '2': ['A', 'B'] } });
  });

  test('a transfer answer with nothing in it still sends the required answers object', async () => {
    replies = [{ status: 422, body: { message: 'The given data was invalid.', code: 2005 } }];
    await apiError(sdk.transfers.answerRfi('id_1', { files: {} }));
    expect(JSON.parse(text(received[0]!))).toEqual({ answers: {} });
  });
});

describe('answerRfi() errors', () => {
  test('a rejected customer answer keeps the details by question key', async () => {
    const message = 'The verification provider rejected the answers for question(s): 2.';
    const body = {
      message,
      error: message,
      code: 9924,
      error_type: 'aml.rfi_answer_rejected',
      details: { '2': ['A file is below the minimum size.'] },
    };
    replies = [{ status: 422, body }];
    const err = await apiError(sdk.customers.answerRfi('id_1', { files: { '2': [new File([BYTES], 'a.png')] } }));
    expect(err).toMatchObject({ status: 422, code: 9924, errorType: 'aml.rfi_answer_rejected', body });
  });

  test.each(owners)('$owner: an RFI in manual review throws a 409, without a retry', async ({ owner }) => {
    const message = 'This RFI requires manual review and cannot be answered via the API.';
    replies = [{ status: 409, body: { message, error: message, code: 0, error_type: 'general.unknown' } }];
    expect(await apiError(sdk[owner].answerRfi('id_1', { answers: { '1': 'x' } }))).toMatchObject({
      status: 409,
      code: 0,
      message,
    });
    expect(received).toHaveLength(1);
  });
});

test('path parameters are encoded', async () => {
  replies = Array(4).fill({ status: 200, body: CUSTOMER_ANSWERED });
  await sdk.customers.getRfi('a/b?c');
  await sdk.customers.answerRfi('a/b?c', { answers: {} });
  await sdk.transfers.getRfi('a/b?c');
  await sdk.transfers.answerRfi('a/b?c', { answers: {} });
  expect(received.map(({ url }) => url)).toEqual([
    '/api/v1/customers/a%2Fb%3Fc/rfi',
    '/api/v1/customers/a%2Fb%3Fc/rfi/answer',
    '/api/v2/transfers/a%2Fb%3Fc/rfi',
    '/api/v2/transfers/a%2Fb%3Fc/rfi/answer',
  ]);
});

test('wrong shapes are rejected (type level)', () => {
  const answer = (_req: AnswerRfiRequest) => {};
  answer({ answers: { '1': 'GOODS', '2': ['A', 'B'] } });
  // @ts-expect-error answers or files is required
  answer({});
  // @ts-expect-error file paths are not accepted
  answer({ files: { '1': 'statement.pdf' } });
  // @ts-expect-error a file goes in files, not in answers
  answer({ answers: { '1': new File([BYTES], 'a.pdf') } });
  // @ts-expect-error limit is [] when there are no limits, so it must be checked first
  void GUIDE_QUESTIONS[1]!.limit.count;
  // @ts-expect-error answers is null until the RFI is answered
  void (() => TRANSFER_RFI.answers['SOURCE_OF_FUNDS']);

  const { limit } = GUIDE_QUESTIONS[1]!;
  expect(Array.isArray(limit) ? undefined : limit.count?.max).toBe(6);
});
