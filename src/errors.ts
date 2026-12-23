// Error classes thrown by OwlPayClient and every service.

interface OwlPayErrorInit {
  status?: number | undefined;
  code?: number | undefined;
  body?: unknown;
  cause?: unknown;
}

interface OwlPayAPIErrorInit extends OwlPayErrorInit {
  status: number;
  headers: Headers;
  errorType?: string | undefined;
  errors?: Record<string, string[]> | undefined;
}

/**
 * Base class of every error thrown for a failed request or a rejected webhook.
 * Check the subclasses with `instanceof` to tell API responses, timeouts and network failures apart.
 */
export class OwlPayError extends Error {
  /** HTTP status. Absent when no complete response was received (timeout, network failure). */
  declare status?: number;
  /**
   * Numeric OwlPay error code, when the response has one. Codes are stable, so branch on `code` rather than
   * `message`. New codes can appear at any time.
   * @see https://harbor-developers.owlpay.com/docs/error-codes
   */
  declare code?: number;
  /** Parsed JSON response body, or the raw text when the body is not JSON. */
  declare body?: unknown;

  constructor(message: string, init: OwlPayErrorInit = {}) {
    super(message, init.cause !== undefined ? { cause: init.cause } : undefined);
    this.name = 'OwlPayError';
    if (init.status !== undefined) this.status = init.status;
    if (init.code !== undefined) this.code = init.code;
    if (init.body !== undefined) this.body = init.body;
  }
}

/**
 * The API answered with a non-2xx status, or with code `2004` (also sent as a 202): an earlier request with the same
 * idempotency key was still being processed when the retries ran out. Repeat the call later with the same key to get
 * the original response. That needs a key you supplied yourself, or `application_transfer_uuid` for `transfers.create`.
 */
export class OwlPayAPIError extends OwlPayError {
  declare status: number;
  declare body: unknown;
  /** Dot-separated identifier that goes with `code` (`error_type`), e.g. `general.validation_error`. */
  declare errorType?: string;
  /**
   * Validation messages per field. Keys are as sent by the API: either field names (`email`) or JSON pointers
   * (`/destination/beneficiary_info`).
   */
  declare errors?: Record<string, string[]>;
  /** Response headers. */
  declare headers: Headers;

  constructor(message: string, init: OwlPayAPIErrorInit) {
    super(message, init);
    this.name = 'OwlPayAPIError';
    this.headers = init.headers;
    if (init.errorType !== undefined) this.errorType = init.errorType;
    if (init.errors !== undefined) this.errors = init.errors;
  }
}

/**
 * The rate limit was hit and the retries ran out. OwlPay signals it with a 403 whose body is not JSON
 * (a JSON 403 is a permission error, thrown as a plain {@link OwlPayAPIError}); any 429 counts too.
 */
export class OwlPayRateLimitError extends OwlPayAPIError {
  constructor(message: string, init: OwlPayAPIErrorInit) {
    super(message, init);
    this.name = 'OwlPayRateLimitError';
  }
}

/**
 * No complete response arrived within `timeoutMs`, on any attempt. A POST, PATCH or PUT may still have been processed.
 * Repeating it is only safe with the same idempotency key, so with one you supplied yourself (or
 * `application_transfer_uuid` for `transfers.create`).
 */
export class OwlPayTimeoutError extends OwlPayError {
  constructor(message: string, init?: OwlPayErrorInit) {
    super(message, init);
    this.name = 'OwlPayTimeoutError';
  }
}

/**
 * The connection failed before a complete response arrived, on every attempt. The original error is in `cause`.
 * A POST, PATCH or PUT may still have been processed; see {@link OwlPayTimeoutError} for when repeating it is safe.
 */
export class OwlPayNetworkError extends OwlPayError {
  constructor(message: string, init?: OwlPayErrorInit) {
    super(message, init);
    this.name = 'OwlPayNetworkError';
  }
}

/** Why `parseWebhookEvent` rejected a webhook. */
export type WebhookErrorReason =
  | 'malformed_header'
  | 'signature_mismatch'
  | 'timestamp_outside_tolerance'
  | 'invalid_json';

/** `parseWebhookEvent` rejected a webhook. Do not process it; `reason` tells why. */
export class OwlPayWebhookError extends OwlPayError {
  /**
   * - `malformed_header`: the `harbor-signature` header is missing, or is not `t=<timestamp>,v1=<hex>`.
   * - `signature_mismatch`: wrong secret, or the body is not the raw body that was signed.
   * - `timestamp_outside_tolerance`: the signature is valid, but older or newer than `toleranceSeconds` allows.
   * - `invalid_json`: the signature is valid, but the body is not a JSON object with an `event` name.
   */
  declare reason: WebhookErrorReason;

  constructor(message: string, init: { reason: WebhookErrorReason; cause?: unknown }) {
    super(message, init);
    this.name = 'OwlPayWebhookError';
    this.reason = init.reason;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isJSON(headers: Headers): boolean {
  return /^\s*application\/([\w.+-]+\+)?json\s*(;|$)/i.test(headers.get('Content-Type') ?? '');
}

function parseBody(text: string, headers: Headers): unknown {
  try {
    const value: unknown = JSON.parse(text);
    // Accept a mislabelled JSON envelope, but keep plain text such as `123` as text.
    return isJSON(headers) || isObject(value) ? value : text;
  } catch {
    return text;
  }
}

/** `general.idempotency_conflict`: a request with the same idempotency key is still being processed. */
export const IDEMPOTENCY_CONFLICT = 2004;

/** Whether a 2xx body is the idempotency conflict envelope instead of a result. Internal, like the constant above. */
export function isIdempotencyConflict(body: unknown): boolean {
  return isObject(body) && body.code === IDEMPOTENCY_CONFLICT && !('data' in body);
}

/** Build the typed error for an error response. Internal: not exported from the package. */
export function createAPIError(res: Response, text: string): OwlPayAPIError {
  const isRateLimit = res.status === 429 || (res.status === 403 && !isJSON(res.headers));
  const body = parseBody(text, res.headers);
  const envelope = isObject(body) ? body : {};
  const { message, code, error_type: errorType, errors } = envelope;
  const fallback = isRateLimit ? 'OwlPay rate limit exceeded' : res.statusText || 'OwlPay API error';

  const ErrorClass = isRateLimit ? OwlPayRateLimitError : OwlPayAPIError;
  return new ErrorClass(typeof message === 'string' && message ? message : fallback, {
    status: res.status,
    headers: res.headers,
    body,
    code: typeof code === 'number' ? code : undefined,
    errorType: typeof errorType === 'string' ? errorType : undefined,
    errors: isObject(errors) ? (errors as Record<string, string[]>) : undefined,
  });
}
