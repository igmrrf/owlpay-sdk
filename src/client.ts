// OwlPay Harbor API client — requires fetch (Node 20+, Bun, Deno, browsers)

import {
  createAPIError,
  IDEMPOTENCY_CONFLICT,
  isIdempotencyConflict,
  OwlPayAPIError,
  OwlPayError,
  OwlPayNetworkError,
  OwlPayRateLimitError,
  OwlPayTimeoutError,
} from './errors.ts';

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

interface RequestOptions {
  /** Default: a new UUID per call. Only a key you supply yourself lets you repeat a failed call safely. */
  idempotencyKey?: string;
  params?: Record<string, string>;
}

interface JsonRequestOptions extends RequestOptions {
  /** `'json'` (default) parses the response. `'bytes'` returns the raw body, and is only accepted by `request`. */
  responseType?: 'json';
}

interface BytesRequestOptions extends RequestOptions {
  responseType: 'bytes';
}

export interface OwlPayClientOptions {
  /** Per-attempt timeout in milliseconds, covering the headers and the body (default: 30 000). */
  timeoutMs?: number | undefined;
  /** Retries after the first attempt (default: 3). `0` disables retries. */
  maxRetries?: number | undefined;
}

/** Longest delay `setTimeout` supports; anything above it fires immediately. */
const MAX_TIMER_MS = 2 ** 31 - 1;
const MAX_BACKOFF_MS = 30_000;

function isRetryable(err: unknown): boolean {
  return (
    err instanceof OwlPayRateLimitError ||
    err instanceof OwlPayTimeoutError ||
    err instanceof OwlPayNetworkError ||
    (err instanceof OwlPayAPIError && (err.status >= 500 || err.code === IDEMPOTENCY_CONFLICT))
  );
}

/** Wait before the next attempt: `Retry-After` when sent, otherwise 1s, 2s, 4s, ... with ±25% jitter. */
function retryDelay(err: unknown, retryCount: number): number {
  const retryAfter = err instanceof OwlPayAPIError ? err.headers.get('Retry-After') : null;
  if (retryAfter) {
    const seconds = Number(retryAfter);
    const delay = Number.isNaN(seconds) ? new Date(retryAfter).getTime() - Date.now() : seconds * 1000;
    if (!Number.isNaN(delay)) return Math.min(Math.max(0, delay), MAX_TIMER_MS);
  }
  return Math.min(1000 * 2 ** retryCount, MAX_BACKOFF_MS) * (0.75 + Math.random() * 0.5);
}

/**
 * Reject a path that the URL parser would turn into another endpoint, e.g. `/customers/..` when an ID is `..`.
 * The parser drops tab, CR and LF, trims other control characters and spaces at the end, reads `\` as `/` and `%2e`
 * as `.`, so the check does the same. Without a leading slash the path would extend the host, and `@host/x` would send
 * the API key elsewhere. The errors leave the path out, because it can contain IDs.
 */
function assertSafePath(path: string): void {
  if (!path.startsWith('/')) throw new Error('OwlPay request path must start with "/".');
  const [pathname = ''] = path.replace(/[\t\r\n]/g, '').split(/[?#]/);
  // The lookbehind keeps a long run of spaces inside the path from backtracking.
  const segments = pathname.replace(/(?<![\0- ])[\0- ]+$/, '').split(/[\\/]/).slice(1);
  if (segments.some((segment) => /^(\.|%2e){0,2}$/i.test(segment))) {
    throw new Error('OwlPay request path has an empty, "." or ".." segment. Check that every ID you pass is valid.');
  }
}

/**
 * Low-level HTTP client for the OwlPay Harbor API.
 * Handles authentication, idempotency keys, and automatic retries.
 * @param apiKey - Your OwlPay API key. Store in an environment variable; never hard-code.
 * @param environment - `'sandbox'` (default) or `'production'`
 * @param options.timeoutMs - Per-attempt timeout in milliseconds (default: 30 000)
 * @param options.maxRetries - Retries after the first attempt (default: 3); `0` disables them
 */
export class OwlPayClient {
  readonly environment: 'sandbox' | 'production';
  private baseURL: string;
  private defaultHeaders: Record<string, string>;
  private timeoutMs: number;
  private maxRetries: number;

  constructor(
    apiKey: string,
    environment: 'sandbox' | 'production' = 'sandbox',
    { timeoutMs = 30_000, maxRetries = 3 }: OwlPayClientOptions = {},
  ) {
    if (!apiKey) throw new Error('OwlPay API key is required');
    this.environment = environment;
    this.timeoutMs = Math.min(timeoutMs, MAX_TIMER_MS);
    this.maxRetries = maxRetries;
    this.baseURL =
      environment === 'sandbox'
        ? 'https://harbor-sandbox.owlpay.com'
        : 'https://harbor.owlpay.com';

    this.defaultHeaders = {
      'X-API-KEY': apiKey,
      Accept: 'application/json',
    };
    try {
      new Headers(this.defaultHeaders);
    } catch {
      // The runtime's own error quotes the header value, which would leak the key.
      throw new Error('OwlPay API key contains characters that are not allowed in an HTTP header');
    }
  }

  /**
   * Send one API request, with retries.
   * A `FormData` body is sent as `multipart/form-data`; any other body is sent as JSON.
   * With `responseType: 'bytes'` the result is the raw response body, whatever its `Content-Type`.
   * Otherwise it is the parsed JSON, or `undefined` for a 204.
   * Rejects without sending anything when `path` has no leading slash, or has an empty, `.` or `..` segment.
   */
  request(method: Method, path: string, body: unknown, options: BytesRequestOptions): Promise<Uint8Array>;
  request<T>(method: Method, path: string, body?: unknown, options?: JsonRequestOptions): Promise<T>;
  // Keep last: `Parameters<OwlPayClient['request']>` reads this one, and a subclass may use it to override `request`.
  request<T>(method: Method, path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  async request(
    method: Method,
    path: string,
    body?: unknown,
    options: JsonRequestOptions | BytesRequestOptions = {},
  ): Promise<unknown> {
    assertSafePath(path);
    const asBytes = options.responseType === 'bytes';
    const isForm = body instanceof FormData;
    const isMutating = ['POST', 'PATCH', 'PUT'].includes(method);
    const headers: Record<string, string> = { ...this.defaultHeaders };

    // fetch sets the multipart Content-Type itself, because only it knows the boundary.
    if (body !== undefined && !isForm) {
      headers['Content-Type'] = 'application/json';
    }

    // Errors are still JSON when the result is a file.
    if (asBytes) headers.Accept = 'application/pdf, application/json';

    if (isMutating) {
      headers['X-Idempotency-Key'] = options.idempotencyKey ?? crypto.randomUUID();
    }

    let url = `${this.baseURL}${path}`;
    if (options.params) {
      url += '?' + new URLSearchParams(options.params).toString();
    }

    // Built once, so every attempt sends the same body and idempotency key. Invalid input throws here, unretried.
    const init: RequestInit = {
      method,
      headers: new Headers(headers),
      body: isForm ? body : body !== undefined ? JSON.stringify(body) : null,
    };

    for (let retryCount = 0; ; retryCount++) {
      try {
        return await this.attempt(url, init, asBytes);
      } catch (err) {
        if (!(retryCount < this.maxRetries) || !isRetryable(err)) throw err;
        const delay = retryDelay(err, retryCount);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }

  private async attempt(url: string, init: RequestInit, asBytes: boolean): Promise<unknown> {
    const { res, bytes } = await this.send(url, init);
    // Decoding a file as text is wasted work. A 202 can be the conflict below instead of a file.
    if (asBytes && res.ok && res.status !== 202) return bytes;
    const text = new TextDecoder().decode(bytes);
    if (!res.ok) throw createAPIError(res, text);
    if (res.status === 204) return undefined;
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch (cause) {
      if (asBytes) return bytes;
      throw new OwlPayError('OwlPay API returned a response that is not valid JSON', {
        status: res.status,
        body: text,
        cause,
      });
    }
    // Sent with a 202 while an earlier attempt with the same key is still running: not a result.
    if (isIdempotencyConflict(body)) throw createAPIError(res, text);
    return asBytes ? bytes : body;
  }

  /** Send one request and read the whole body, both within `timeoutMs`. */
  private async send(url: string, init: RequestInit): Promise<{ res: Response; bytes: Uint8Array }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      return { res, bytes: new Uint8Array(await res.arrayBuffer()) };
    } catch (cause) {
      if (controller.signal.aborted) {
        throw new OwlPayTimeoutError(`OwlPay request timed out after ${this.timeoutMs} ms`, { cause });
      }
      const reason = cause instanceof Error ? cause.message : String(cause);
      throw new OwlPayNetworkError(`OwlPay request failed: ${reason}`, { cause });
    } finally {
      clearTimeout(timer);
    }
  }

  get<T>(path: string, params?: Record<string, string>): Promise<T> {
    return this.request<T>('GET', path, undefined, params ? { params } : {});
  }

  post<T>(path: string, body?: unknown, opts?: JsonRequestOptions): Promise<T> {
    return this.request<T>('POST', path, body, opts);
  }

  patch<T>(path: string, body?: unknown, opts?: JsonRequestOptions): Promise<T> {
    return this.request<T>('PATCH', path, body, opts);
  }

  put<T>(path: string, body?: unknown, opts?: JsonRequestOptions): Promise<T> {
    return this.request<T>('PUT', path, body, opts);
  }

  delete<T>(path: string): Promise<T> {
    return this.request<T>('DELETE', path);
  }
}
