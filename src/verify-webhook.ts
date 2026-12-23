import { OwlPayWebhookError } from './errors.ts';
import type { WebhookErrorReason } from './errors.ts';
import type { CustomerWebhookEvent, TransferWebhookEvent, WebhookEvent, WebhookEventOf } from './types.ts';

export interface VerifyWebhookOptions {
  /**
   * Reject webhooks whose timestamp is more than this many seconds away from now, in either direction.
   * Off by default. `300` is a good value.
   *
   * Harbor does not document the unit of the timestamp. The SDK reads it as Unix seconds, like Harbor's example.
   */
  toleranceSeconds?: number | undefined;
  /** Current time in Unix seconds, for tests. Default: the system clock. */
  now?: number | undefined;
}

const encoder = new TextEncoder();

function toBytes(payload: string | Uint8Array): Uint8Array {
  if (typeof payload === 'string') return encoder.encode(payload);
  if (ArrayBuffer.isView(payload)) return new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength);
  if ((payload as unknown) instanceof ArrayBuffer) return new Uint8Array(payload);
  throw new TypeError('Webhook payload must be the raw request body (a string or Uint8Array), not a parsed object');
}

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> | undefined {
  if (!/^([0-9a-f]{2})+$/i.test(hex)) return undefined;
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

/** Parse `t=<timestamp>,v1=<hex>`. Several `v1` values are allowed; those that are not hex are skipped. */
function parseHeader(header: string): { timestamp: string; signatures: Uint8Array<ArrayBuffer>[] } | undefined {
  // A missing header is `undefined` or `null` at runtime, whatever the caller's cast says.
  if (typeof header !== 'string') return undefined;
  let timestamp = '';
  const signatures: Uint8Array<ArrayBuffer>[] = [];
  for (const segment of header.split(',')) {
    const [, key, value = ''] = /^([^=]*)=(.*)$/.exec(segment.trim()) ?? [];
    if (key === 't') timestamp = value;
    if (key === 'v1') {
      const signature = hexToBytes(value);
      if (signature) signatures.push(signature);
    }
  }
  return timestamp && signatures.length ? { timestamp, signatures } : undefined;
}

/** Compare two signatures of equal length. Reads every byte, so the time taken does not show where they differ. */
function equalSignatures(a: Uint8Array, b: Uint8Array): boolean {
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i]! ^ b[i]!;
  return difference === 0;
}

/**
 * Check a webhook. Returns why it was rejected, or a copy of the body bytes that were verified.
 * Computes at most one HMAC, however many signatures the header has: anyone can send a header with thousands.
 */
async function check(
  payload: string | Uint8Array,
  header: string,
  secret: string,
  { toleranceSeconds, now = Math.floor(Date.now() / 1000) }: VerifyWebhookOptions,
  needsReason: boolean,
): Promise<Exclude<WebhookErrorReason, 'invalid_json'> | Uint8Array> {
  const parsed = parseHeader(header);
  if (!parsed) return 'malformed_header';
  // `null` would otherwise become the guessable key "null".
  if (typeof secret !== 'string' || !secret) throw new TypeError('Webhook secret must be a non-empty string');
  const body = toBytes(payload);

  // Written so that a timestamp or tolerance that is not a number is rejected.
  const isOld = toleranceSeconds !== undefined && !(Math.abs(now - Number(parsed.timestamp)) <= toleranceSeconds);
  // A bad signature is reported before an old timestamp, so only skip the HMAC when nobody sees the reason.
  if (isOld && !needsReason) return 'timestamp_outside_tolerance';

  // An HMAC-SHA256 signature is 32 bytes.
  const signatures = parsed.signatures.filter((signature) => signature.length === 32);
  if (!signatures.length) return 'signature_mismatch';

  // Harbor signs "{timestamp}.{body}". Join bytes, not strings: decoding the body would alter invalid UTF-8.
  const prefix = encoder.encode(`${parsed.timestamp}.`);
  const signed = new Uint8Array(prefix.length + body.length);
  signed.set(prefix);
  signed.set(body, prefix.length);

  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const expected = new Uint8Array(await crypto.subtle.sign('HMAC', key, signed));
  if (!signatures.some((signature) => equalSignatures(signature, expected))) return 'signature_mismatch';

  return isOld ? 'timestamp_outside_tolerance' : signed.subarray(prefix.length);
}

/**
 * Check the signature of a webhook. Use {@link parseWebhookEvent} to also get the typed event.
 * @param payload - The raw request body. Do not parse it first.
 * @param harborSignatureHeader - Value of the `harbor-signature` header
 * @param secret - The subscription's `callback_secret`
 * @param options - Set `toleranceSeconds` to also reject old webhooks
 */
export async function verifyWebhookSignature(
  payload: string | Uint8Array,
  harborSignatureHeader: string,
  secret: string,
  options: VerifyWebhookOptions = {},
): Promise<boolean> {
  return typeof (await check(payload, harborSignatureHeader, secret, options, false)) !== 'string';
}

const MESSAGES: Record<WebhookErrorReason, string> = {
  malformed_header: 'The harbor-signature header is missing or malformed',
  signature_mismatch: 'The webhook signature does not match the payload',
  timestamp_outside_tolerance: 'The webhook timestamp is outside the tolerance',
  invalid_json: 'The webhook payload is not a JSON object with an event name',
};

function webhookError(reason: WebhookErrorReason, cause?: unknown): OwlPayWebhookError {
  return new OwlPayWebhookError(MESSAGES[reason], { reason, cause });
}

/**
 * Check the signature of a webhook, then parse it. Takes the same arguments as {@link verifyWebhookSignature}.
 *
 * Only `event` is checked after parsing. The other fields are typed from Harbor's documentation, not validated.
 * @throws {OwlPayWebhookError} The webhook was rejected; see its `reason`.
 * @example
 * const event = await parseWebhookEvent(rawBody, header, secret, { toleranceSeconds: 300 });
 * if (isTransferEvent(event)) console.log(event.uuid, event.status);
 */
export async function parseWebhookEvent(
  payload: string | Uint8Array,
  harborSignatureHeader: string,
  secret: string,
  options: VerifyWebhookOptions = {},
): Promise<WebhookEvent> {
  const result = await check(payload, harborSignatureHeader, secret, options, true);
  if (typeof result === 'string') throw webhookError(result);

  let event: unknown;
  try {
    event = JSON.parse(typeof payload === 'string' ? payload : new TextDecoder('utf-8', { fatal: true }).decode(result));
  } catch (cause) {
    throw webhookError('invalid_json', cause);
  }
  if (typeof (event as { event?: unknown } | null)?.event !== 'string') throw webhookError('invalid_json');
  return event as WebhookEvent;
}

/**
 * Whether `event` is the single event `name`, e.g. `'transfer.status.completed'`. Wildcards never match.
 * @example
 * if (isWebhookEvent(event, 'bank_account.micro_deposit.received')) console.log(event.amount);
 */
export function isWebhookEvent<const Name extends string>(
  event: WebhookEvent,
  name: string extends Name ? never : Name,
): event is WebhookEventOf<Name>;
export function isWebhookEvent(event: WebhookEvent, name: string): boolean;
export function isWebhookEvent(event: WebhookEvent, name: string): boolean {
  return event.event === name;
}

/** Whether `event` is a `customer.*` event. `customer_onboarding.*` events are not. */
export function isCustomerEvent(event: WebhookEvent): event is CustomerWebhookEvent {
  return event.event.startsWith('customer.');
}

/** Whether `event` is a `transfer.*` event. */
export function isTransferEvent(event: WebhookEvent): event is TransferWebhookEvent {
  return event.event.startsWith('transfer.');
}
