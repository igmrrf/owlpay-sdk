import { describe, test, expect, beforeAll, beforeEach, afterAll } from 'bun:test';
import { createServer } from 'node:http';
import type { IncomingHttpHeaders, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { OwlPayAPIError, OwlPayClient, OwlPayError } from '../src/index.ts';
import type { FileInput } from '../src/index.ts';
import { appendFile } from '../src/file-input.ts';

type Reply = (res: ServerResponse) => void;

interface Received {
  method: string;
  headers: IncomingHttpHeaders;
  body: Uint8Array<ArrayBuffer>;
}

/** Every byte value, CRLF and a boundary look-alike: none of it survives a text round trip. */
const BYTES = new Uint8Array([...Array(256).keys(), 13, 10, 45, 45, 13, 10, 0xff, 0xfe, 0xc3, 0x28]);

let server: Server;
let baseURL: string;
let received: Received[];
let replies: Reply[];

beforeAll(async () => {
  server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    received.push({ method: req.method!, headers: req.headers, body: new Uint8Array(Buffer.concat(chunks)) });
    replies[Math.min(received.length, replies.length) - 1]!(res);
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
  replies = [json(200, { data: 'ok' })];
});

function reply(status: number, body: string | Uint8Array | undefined, headers: Record<string, string> = {}): Reply {
  return (res) => res.writeHead(status, headers).end(body);
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Reply {
  return reply(status, JSON.stringify(body), { 'Content-Type': 'application/json', ...headers });
}

function makeClient(maxRetries = 3): OwlPayClient {
  const client = new OwlPayClient('test-key', 'sandbox', { maxRetries });
  Object.assign(client, { baseURL });
  return client;
}

function parseForm({ headers, body }: Received): Promise<FormData> {
  return new Response(body, { headers: { 'Content-Type': headers['content-type']! } }).formData() as Promise<FormData>;
}

async function sentFile(request: Received, field = 'file'): Promise<{ name: string; type: string; bytes: Uint8Array }> {
  const file = (await parseForm(request)).get(field) as File;
  return { name: file.name, type: file.type, bytes: new Uint8Array(await file.arrayBuffer()) };
}

async function failure(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('expected the request to fail');
    },
    (err: unknown) => err,
  );
}

describe('multipart requests', () => {
  test('arrive with a boundary, the fields, the file name and the exact bytes', async () => {
    const form = new FormData();
    form.append('document_type', 'INVOICE');
    form.append('file', new Blob([BYTES], { type: 'application/pdf' }), 'invoice é.pdf');

    const result = await makeClient().post<{ data: string }>('/upload', form, { idempotencyKey: 'my-key' });

    expect(result).toEqual({ data: 'ok' });
    expect(received).toHaveLength(1);
    const { method, headers } = received[0]!;
    expect(method).toBe('POST');
    expect(headers['content-type']).toMatch(/^multipart\/form-data; ?boundary=.+/);
    expect(headers['x-idempotency-key']).toBe('my-key');
    expect(headers['x-api-key']).toBe('test-key');
    expect(headers.accept).toBe('application/json');
    expect((await parseForm(received[0]!)).get('document_type')).toBe('INVOICE');
    expect(await sentFile(received[0]!)).toEqual({ name: 'invoice é.pdf', type: 'application/pdf', bytes: BYTES });
  });

  test('a retry after a 500 resends the whole body with the same generated key', async () => {
    replies = [json(500, { message: 'boom' }, { 'Retry-After': '0' }), json(200, { data: 'ok' })];
    const form = new FormData();
    form.append('description', 'text');
    form.append('file', new Blob([BYTES]), 'a.pdf');

    await makeClient().post('/upload', form);

    expect(received).toHaveLength(2);
    for (const request of received) {
      expect((await parseForm(request)).get('description')).toBe('text');
      const { name, bytes } = await sentFile(request);
      expect(name).toBe('a.pdf');
      expect(bytes).toEqual(BYTES);
    }
    const [first, second] = received.map(({ headers }) => headers['x-idempotency-key']);
    expect(first).toMatch(/^[0-9a-f-]{36}$/);
    expect(second).toBe(first);
  });

  test('a 422 throws OwlPayAPIError after one attempt', async () => {
    replies = [json(422, { code: 2005, message: 'bad file', errors: { file: ['too small'] } })];
    const err = await failure(makeClient().post('/upload', new FormData()));
    expect(err).toBeInstanceOf(OwlPayAPIError);
    expect((err as OwlPayAPIError).errors).toEqual({ file: ['too small'] });
    expect(received).toHaveLength(1);
  });
});

describe("responseType: 'bytes'", () => {
  const download = (client = makeClient()) => client.request('GET', '/pdf', undefined, { responseType: 'bytes' });

  for (const contentType of ['application/pdf', 'text/plain; charset=utf-8', 'application/json']) {
    test(`returns the exact bytes when the response is ${contentType}`, async () => {
      replies = [reply(200, BYTES, { 'Content-Type': contentType })];
      const bytes = await download();
      expect(bytes).toBeInstanceOf(Uint8Array);
      expect(bytes).toEqual(BYTES);
      expect(received[0]!.headers.accept).toBe('application/pdf, application/json');
    });
  }

  test('a UTF-8 byte order mark is kept', async () => {
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, 0x41]);
    replies = [reply(200, withBom)];
    expect(await download()).toEqual(withBom);
  });

  test('a 422 JSON body throws OwlPayAPIError with the parsed envelope', async () => {
    replies = [json(422, { code: 2005, message: 'not completed yet' })];
    const err = (await failure(download())) as OwlPayAPIError;
    expect(err).toBeInstanceOf(OwlPayAPIError);
    expect(err.status).toBe(422);
    expect(err.code).toBe(2005);
    expect(err.message).toBe('not completed yet');
    expect(err.body).toEqual({ code: 2005, message: 'not completed yet' });
  });

  test('a 500 is retried', async () => {
    replies = [json(500, {}, { 'Retry-After': '0' }), reply(200, BYTES)];
    expect(await download()).toEqual(BYTES);
    expect(received).toHaveLength(2);
  });

  test('a 202 idempotency conflict is retried, never returned as the file', async () => {
    replies = [json(202, { code: 2004, message: 'processing' }, { 'Retry-After': '0' }), reply(200, BYTES)];
    const bytes = await makeClient().request('POST', '/pdf', {}, { responseType: 'bytes' });
    expect(bytes).toEqual(BYTES);
    expect(received).toHaveLength(2);
  });

  for (const [name, body] of [['binary', BYTES], ['JSON', new TextEncoder().encode('{"data":1}')]] as const) {
    test(`any other 202 returns its ${name} body`, async () => {
      replies = [reply(202, body)];
      expect(await download()).toEqual(body);
    });
  }

  test('a 204 returns no bytes', async () => {
    replies = [reply(204, undefined)];
    expect(await download()).toEqual(new Uint8Array());
  });
});

describe('empty responses', () => {
  test('a 204 resolves to undefined', async () => {
    replies = [reply(204, undefined)];
    const result: void = await makeClient().delete<void>('/wallets/1');
    expect(result).toBeUndefined();
    expect(received.map(({ method }) => method)).toEqual(['DELETE']);
  });

  test('an empty 200 is still an error', async () => {
    replies = [reply(200, undefined)];
    const err = await failure(makeClient().delete('/wallets/1'));
    expect(err).toBeInstanceOf(OwlPayError);
    expect((err as OwlPayError).status).toBe(200);
  });
});

describe('appendFile', () => {
  /** What a service method does: build the form, then send it. */
  async function upload(file: FileInput, fileName?: string): Promise<void> {
    const form = new FormData();
    appendFile(form, 'file', file, fileName);
    await makeClient().post('/upload', form);
  }

  // A view into a larger buffer: only its own bytes may be sent.
  const pooled = Buffer.concat([Buffer.from('before'), BYTES, Buffer.from('after')]).subarray(6, 6 + BYTES.length);

  const cases: [string, FileInput, string | undefined, string][] = [
    ['a File uses its own name', new File([BYTES], 'own.pdf'), undefined, 'own.pdf'],
    ['fileName overrides File.name', new File([BYTES], 'own.pdf'), 'given.pdf', 'given.pdf'],
    ['a Blob with fileName', new Blob([BYTES]), 'blob.pdf', 'blob.pdf'],
    ['a Uint8Array with fileName', BYTES, 'array.pdf', 'array.pdf'],
    ['a Buffer view with fileName', pooled, 'buffer.pdf', 'buffer.pdf'],
    ['an ArrayBuffer with fileName', BYTES.slice().buffer, 'raw.pdf', 'raw.pdf'],
  ];
  for (const [title, file, fileName, expected] of cases) {
    test(title, async () => {
      await upload(file, fileName);
      const { name, bytes } = await sentFile(received[0]!);
      expect(name).toBe(expected);
      expect(bytes).toEqual(BYTES);
    });
  }

  test('keeps the type of a Blob', async () => {
    await upload(new Blob([BYTES], { type: 'image/png' }), 'a.png');
    expect((await sentFile(received[0]!)).type).toBe('image/png');
  });

  const unnamed: [string, FileInput, string?][] = [
    ['Uint8Array', BYTES],
    ['Buffer', pooled],
    ['ArrayBuffer', BYTES.slice().buffer],
    ['Blob', new Blob([BYTES])],
    ['File with an empty name', new File([BYTES], '')],
    ['Uint8Array with an empty fileName', BYTES, ''],
  ];
  for (const [title, file, fileName] of unnamed) {
    test(`${title}: throws before any request`, async () => {
      const err = await failure(upload(file, fileName));
      expect((err as Error).message).toStartWith('fileName is required for "file"');
      expect(received).toHaveLength(0);
    });
  }
});

// Checked by `tsc --noEmit`; never called.
export async function typeChecks(client: OwlPayClient): Promise<void> {
  const bytes: Uint8Array = await client.request('GET', '/x', undefined, { responseType: 'bytes' });
  const parsed: { a: 1 } = await client.request<{ a: 1 }>('GET', '/x', undefined, { responseType: 'json' });
  const nothing: void = await client.delete<void>('/x');
  // @ts-expect-error bytes are not a string
  const text: string = await client.request('GET', '/x', undefined, { responseType: 'bytes' });
  // @ts-expect-error a result type cannot be combined with bytes
  await client.request<{ a: 1 }>('GET', '/x', undefined, { responseType: 'bytes' });
  // @ts-expect-error unknown response type
  await client.request('GET', '/x', undefined, { responseType: 'blob' });
  // @ts-expect-error post always parses JSON
  await client.post('/x', {}, { responseType: 'bytes' });
  // @ts-expect-error file paths are not accepted
  const path: FileInput = '/tmp/invoice.pdf';
  const options = { params: {}, responseType: 'bytes' as const };
  // @ts-expect-error also when the options come from a variable
  await client.post('/x', {}, options);
  const subclass: OwlPayClient = new LoggingClient('test-key');
  void [bytes, parsed, nothing, text, path, subclass];
}

/** An override typed with `Parameters`, as written before `responseType` existed. It must keep compiling. */
class LoggingClient extends OwlPayClient {
  override async request<T>(...args: Parameters<OwlPayClient['request']>): Promise<T> {
    return super.request<T>(...args);
  }
}
