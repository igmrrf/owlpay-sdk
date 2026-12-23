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

  async request<T>(
    method: Method,
    path: string,
    body?: unknown,
    options: RequestOptions = {},
  ): Promise<T> {
    const isMutating = ['POST', 'PATCH', 'PUT'].includes(method);
    const headers: Record<string, string> = { ...this.defaultHeaders };

    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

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
      body: body !== undefined ? JSON.stringify(body) : null,
    };

    for (let retryCount = 0; ; retryCount++) {
      try {
        return await this.attempt<T>(url, init);
      } catch (err) {
        if (!(retryCount < this.maxRetries) || !isRetryable(err)) throw err;
        const delay = retryDelay(err, retryCount);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }

  private async attempt<T>(url: string, init: RequestInit): Promise<T> {
    const { res, text } = await this.send(url, init);
    if (!res.ok) throw createAPIError(res, text);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch (cause) {
      throw new OwlPayError('OwlPay API returned a response that is not valid JSON', {
        status: res.status,
        body: text,
        cause,
      });
    }
    // Sent with a 202 while an earlier attempt with the same key is still running: not a result.
    if (isIdempotencyConflict(body)) throw createAPIError(res, text);
    return body as T;
  }

  /** Send one request and read the whole body, both within `timeoutMs`. */
  private async send(url: string, init: RequestInit): Promise<{ res: Response; text: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      return { res, text: await res.text() };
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

  post<T>(path: string, body?: unknown, opts?: RequestOptions): Promise<T> {
    return this.request<T>('POST', path, body, opts);
  }

  patch<T>(path: string, body?: unknown, opts?: RequestOptions): Promise<T> {
    return this.request<T>('PATCH', path, body, opts);
  }

  put<T>(path: string, body?: unknown, opts?: RequestOptions): Promise<T> {
    return this.request<T>('PUT', path, body, opts);
  }

  delete<T>(path: string): Promise<T> {
    return this.request<T>('DELETE', path);
  }
}
