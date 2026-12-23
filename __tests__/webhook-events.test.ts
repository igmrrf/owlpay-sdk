import { describe, test, expect, spyOn } from 'bun:test';
import {
  isCustomerEvent,
  isTransferEvent,
  isWebhookEvent,
  OwlPayError,
  OwlPayWebhookError,
  parseWebhookEvent,
  verifyWebhookSignature,
} from '../src/index.ts';
import type { VerifyWebhookOptions, WebhookErrorReason, WebhookEvent } from '../src/index.ts';
import { customerEvent, header, microDepositEvent, NOW, SECRET, sign, transferEvent } from './webhook-fixtures.ts';

const BODY = JSON.stringify(transferEvent);

async function rejection(
  payload: string | Uint8Array,
  signature: string,
  options?: VerifyWebhookOptions,
): Promise<OwlPayWebhookError> {
  const error = await parseWebhookEvent(payload, signature, SECRET, options).then(
    () => undefined,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(OwlPayWebhookError);
  return error as OwlPayWebhookError;
}

/** Both functions must agree on everything but JSON. */
async function expectRejected(
  payload: string | Uint8Array,
  signature: string,
  reason: WebhookErrorReason,
  options?: VerifyWebhookOptions,
): Promise<void> {
  expect((await rejection(payload, signature, options)).reason).toBe(reason);
  expect(await verifyWebhookSignature(payload, signature, SECRET, options)).toBe(false);
}

async function expectAccepted(payload: string | Uint8Array, signature: string, options?: VerifyWebhookOptions) {
  expect(await verifyWebhookSignature(payload, signature, SECRET, options)).toBe(true);
  expect((await parseWebhookEvent(payload, signature, SECRET, options)).event).toBe('transfer.status.completed');
}

describe('timestamp tolerance', () => {
  const signedAt = (offset: number) => header(BODY, { t: String(NOW + offset) });
  const options = { toleranceSeconds: 300, now: NOW };

  test('accepts timestamps up to the limit, in both directions', async () => {
    for (const offset of [0, -299, -300, 300]) await expectAccepted(BODY, signedAt(offset), options);
  });

  test('rejects timestamps past the limit, in both directions', async () => {
    for (const offset of [-301, 301]) {
      await expectRejected(BODY, signedAt(offset), 'timestamp_outside_tolerance', options);
    }
  });

  test('is off by default', async () => {
    await expectAccepted(BODY, header(BODY, { t: '1' }));
    await expectAccepted(BODY, header(BODY, { t: '1' }), { now: NOW });
    await expectAccepted(BODY, header(BODY, { t: '1' }), { toleranceSeconds: undefined });
  });

  test('0 accepts only the current second', async () => {
    await expectAccepted(BODY, signedAt(0), { toleranceSeconds: 0, now: NOW });
    await expectRejected(BODY, signedAt(-1), 'timestamp_outside_tolerance', { toleranceSeconds: 0, now: NOW });
  });

  test('uses the system clock in seconds', async () => {
    const seconds = Math.floor(Date.now() / 1000);
    await expectAccepted(BODY, header(BODY, { t: String(seconds) }), { toleranceSeconds: 60 });
    await expectRejected(BODY, header(BODY, { t: String(seconds - 120) }), 'timestamp_outside_tolerance', {
      toleranceSeconds: 60,
    });
  });

  test('rejects when the timestamp or the tolerance is not a number', async () => {
    await expectRejected(BODY, header(BODY, { t: 'soon' }), 'timestamp_outside_tolerance', options);
    await expectRejected(BODY, signedAt(0), 'timestamp_outside_tolerance', { toleranceSeconds: NaN, now: NOW });
  });

  test('reports a bad signature before an old timestamp', async () => {
    await expectRejected(BODY, `t=1,v1=${'a'.repeat(64)}`, 'signature_mismatch', options);
  });
});

describe('raw bytes', () => {
  // 0xff and 0xfe never occur in UTF-8.
  const bytes = new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]);

  test('verifies bytes that are not valid UTF-8', async () => {
    expect(await verifyWebhookSignature(bytes, header(bytes), SECRET)).toBe(true);
  });

  test('tells different invalid bytes apart', async () => {
    const other = new Uint8Array([0x7b, 0xfe, 0xff, 0x7d]);
    expect(await verifyWebhookSignature(other, header(bytes), SECRET)).toBe(false);
  });

  test('respects the bounds of a view into a larger buffer', async () => {
    const view = new TextEncoder().encode(`xx${BODY}yy`).subarray(2, -2);
    await expectAccepted(view, header(BODY));
  });

  test('accepts a Buffer and multi-byte text', async () => {
    const body = JSON.stringify({ ...transferEvent, meta_data: { note: 'Zoë 🦉' } });
    await expectAccepted(Buffer.from(body), header(body));
    await expectAccepted(body, header(body));
  });

  test('throws a TypeError for a body that was already parsed', async () => {
    await expect(verifyWebhookSignature(transferEvent as never, header(BODY), SECRET)).rejects.toThrow(TypeError);
  });
});

describe('header parsing', () => {
  const good = sign(BODY);
  const bad = 'a'.repeat(64);

  test('accepts the header when any v1 matches', async () => {
    await expectAccepted(BODY, `t=${NOW},v1=${good},v1=${bad}`);
    await expectAccepted(BODY, `t=${NOW},v1=${bad},v1=${good}`);
    await expectAccepted(BODY, `t=${NOW},v1=nothex,v1=${good}`);
  });

  test('rejects the header when no v1 matches', async () => {
    await expectRejected(BODY, `t=${NOW},v1=${bad},v1=${'b'.repeat(64)}`, 'signature_mismatch');
  });

  test('ignores whitespace around segments, unknown segments and hex case', async () => {
    await expectAccepted(BODY, `  t=${NOW} , v1=${good}  `);
    await expectAccepted(BODY, `v0=x,flag,t=${NOW},v1=${good.toUpperCase()}`);
  });

  test('rejects malformed headers', async () => {
    const headers = ['', 'garbage', `v1=${good}`, `t=,v1=${good}`, `t=${NOW}`, `t=${NOW},v1=`, `t=${NOW},v1=abc`];
    // parseInt would read "1g" as 1.
    headers.push(`t=${NOW},v1=${'1g'.repeat(32)}`);
    for (const h of headers) await expectRejected(BODY, h, 'malformed_header');
  });

  test('treats an absent header as malformed', async () => {
    await expectRejected(BODY, undefined as never, 'malformed_header');
    await expectRejected(BODY, null as never, 'malformed_header');
  });
});

describe('work per request', () => {
  const good = sign(BODY);
  const options = { toleranceSeconds: 300, now: NOW };

  /** Run `verify` and count the HMAC operations it starts. */
  async function countHmacs(verify: () => Promise<unknown>): Promise<number> {
    const spies = [spyOn(crypto.subtle, 'sign'), spyOn(crypto.subtle, 'verify')];
    try {
      await verify();
      return spies.reduce((total, spy) => total + spy.mock.calls.length, 0);
    } finally {
      for (const spy of spies) spy.mockRestore();
    }
  }

  test('computes one HMAC, however many v1 values there are', async () => {
    const many = `,v1=${'a'.repeat(64)}`.repeat(240);
    expect(await countHmacs(() => expectAccepted(BODY, `t=${NOW},v1=${good}`))).toBe(2); // one per function
    expect(await countHmacs(() => expectAccepted(BODY, `t=${NOW}${many},v1=${good}`))).toBe(2);
    expect(await countHmacs(() => expectRejected(BODY, `t=${NOW}${many}`, 'signature_mismatch'))).toBe(2);
  });

  test('computes none when the header cannot be valid', async () => {
    const short = `t=${NOW}${',v1=aa'.repeat(2500)}`;
    expect(await countHmacs(() => expectRejected(BODY, short, 'signature_mismatch'))).toBe(0);
    expect(await countHmacs(() => expectRejected(BODY, `v1=${good}`, 'malformed_header'))).toBe(0);
  });

  test('computes none for an old timestamp when no reason is reported', async () => {
    const old = header(BODY, { t: '1' });
    expect(await countHmacs(() => verifyWebhookSignature(BODY, old, SECRET, options))).toBe(0);
    expect(await countHmacs(() => rejection(BODY, old, options))).toBe(1);
  });

  test('rejects a signature that differs in any one byte', async () => {
    for (let i = 0; i < 64; i += 2) {
      const changed = good.slice(0, i) + (good.slice(i, i + 2) === '00' ? '01' : '00') + good.slice(i + 2);
      expect(await verifyWebhookSignature(BODY, `t=${NOW},v1=${changed}`, SECRET)).toBe(false);
    }
  });
});

describe('forged signatures', () => {
  const flip = (hex: string, positions: number[]) => {
    const bytes = Buffer.from(hex, 'hex');
    for (const i of positions) bytes[i]! ^= 0x01;
    return bytes.toString('hex');
  };

  test('rejects differences that would cancel each other out', async () => {
    for (const positions of [[0, 1], [0, 31], [4, 9, 17, 30]]) {
      await expectRejected(BODY, `t=${NOW},v1=${flip(sign(BODY), positions)}`, 'signature_mismatch');
    }
  });

  test('rejects the right signature with bytes added or removed', async () => {
    const valid = sign(BODY);
    for (const hex of [`${valid}00`, `${valid}${valid}`, `00${valid}`, valid.slice(0, -2), valid.slice(0, 2)]) {
      await expectRejected(BODY, `t=${NOW},v1=${hex}`, 'signature_mismatch');
    }
  });
});

describe('untyped input', () => {
  test('throws a TypeError for a missing secret or one that is not a string', async () => {
    for (const secret of ['', null, undefined, {}]) {
      const signature = header(BODY, { secret: String(secret) });
      await expect(parseWebhookEvent(BODY, signature, secret as never)).rejects.toThrow(TypeError);
      await expect(verifyWebhookSignature(BODY, signature, secret as never)).rejects.toThrow(TypeError);
    }
  });

  test('checks the content of a DataView', async () => {
    const view = new DataView(new TextEncoder().encode(BODY).buffer) as never;
    await expectAccepted(view, header(BODY));
    await expectRejected(view, header(''), 'signature_mismatch');
  });

  test('parses the bytes it verified, even if the buffer changes meanwhile', async () => {
    const buffer = Buffer.from('{"event":"a.b"}');
    const pending = parseWebhookEvent(buffer, header('{"event":"a.b"}'), SECRET);
    buffer.write('{"event":"z.z"}');
    expect((await pending).event).toBe('a.b');
  });
});

describe('parseWebhookEvent()', () => {
  test('round-trips the documented payloads, as text and as bytes', async () => {
    for (const payload of [customerEvent, transferEvent, microDepositEvent]) {
      const body = JSON.stringify(payload, null, 4);
      expect(await parseWebhookEvent(body, header(body), SECRET)).toEqual(payload as WebhookEvent);
      expect(await parseWebhookEvent(Buffer.from(body), header(body), SECRET)).toEqual(payload as WebhookEvent);
    }
  });

  test('returns events it does not know', async () => {
    const body = JSON.stringify({ event: 'something.new', nested: { a: 1 } });
    const event = await parseWebhookEvent(body, header(body), SECRET);
    expect(event).toEqual({ event: 'something.new', nested: { a: 1 } });
    expect(isCustomerEvent(event) || isTransferEvent(event)).toBe(false);
  });

  test('rejects a wrong secret and a changed body', async () => {
    await expectRejected(BODY, header(BODY, { secret: 'other' }), 'signature_mismatch');
    await expectRejected(BODY.replace('100.08', '900.08'), header(BODY), 'signature_mismatch');
  });

  test('rejects a signed body that is not JSON, with the cause', async () => {
    const error = await rejection('{"event":', header('{"event":'));
    expect(error.reason).toBe('invalid_json');
    expect(error.cause).toBeInstanceOf(SyntaxError);

    // {"event":"<0xff>"}: decoding it leniently would pass on a silently altered value.
    const bytes = Buffer.concat([Buffer.from('{"event":"'), Buffer.from([0xff]), Buffer.from('"}')]);
    expect((await rejection(bytes, header(bytes))).reason).toBe('invalid_json');
  });

  test('rejects signed JSON without an event name', async () => {
    for (const body of ['null', '[]', '"text"', '1', '{}', '{"event":1}']) {
      expect((await rejection(body, header(body))).reason).toBe('invalid_json');
    }
  });

  test('throws an OwlPayError without secret, signature or payload in the message', async () => {
    const error = await rejection(BODY, `t=${NOW},v1=${'a'.repeat(64)}`);
    expect(error).toBeInstanceOf(OwlPayError);
    expect(error.name).toBe('OwlPayWebhookError');
    expect(error.status).toBeUndefined();
    expect('cause' in error).toBe(false);
    expect(error.message).toBe('The webhook signature does not match the payload');
  });
});

describe('guards', () => {
  const event = (name: string): WebhookEvent => ({ event: name });

  test('isCustomerEvent matches customer.* only', () => {
    expect(isCustomerEvent(customerEvent)).toBe(true);
    expect(isCustomerEvent(event('customer.future.event'))).toBe(true);
    expect(isCustomerEvent(event('customer_onboarding.verified'))).toBe(false);
    expect(isCustomerEvent(transferEvent)).toBe(false);
  });

  test('isTransferEvent matches transfer.* only', () => {
    expect(isTransferEvent(transferEvent)).toBe(true);
    expect(isTransferEvent(event('transfer.sub_status.cpn_rfi'))).toBe(true);
    expect(isTransferEvent(microDepositEvent)).toBe(false);
  });

  test('isWebhookEvent matches one exact name', () => {
    expect(isWebhookEvent(microDepositEvent, 'bank_account.micro_deposit.received')).toBe(true);
    expect(isWebhookEvent(transferEvent, 'transfer.status.completed')).toBe(true);
    expect(isWebhookEvent(transferEvent, 'transfer.status.expired')).toBe(false);
    expect(isWebhookEvent(transferEvent, 'transfer.*')).toBe(false);
  });
});
