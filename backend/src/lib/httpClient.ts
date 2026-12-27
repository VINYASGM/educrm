export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

export type HttpClientErrorCode = 'HTTP_TIMEOUT' | 'HTTP_NETWORK_ERROR' | 'HTTP_ABORTED';

export class HttpClientError extends Error {
  readonly code: HttpClientErrorCode;
  readonly retryable: boolean;

  constructor(code: HttpClientErrorCode, message: string, options: { retryable?: boolean; cause?: unknown } = {}) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = 'HttpClientError';
    this.code = code;
    this.retryable = options.retryable ?? code !== 'HTTP_ABORTED';
  }
}

export const IDEMPOTENT_METHODS: ReadonlySet<string> = new Set([
  'GET',
  'HEAD',
  'OPTIONS',
  'PUT',
  'DELETE',
  'TRACE',
]);

export const DEFAULT_RETRY_STATUSES: readonly number[] = [408, 425, 429, 500, 502, 503, 504];

export interface HttpClientOptions {
  requestTimeoutMs?: number;
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  retryStatuses?: readonly number[];
  allowNonIdempotent?: boolean;
  fetchImpl?: FetchLike;
  sleepImpl?: (ms: number) => Promise<void>;
  randomImpl?: () => number;
}

const DEFAULT_TIMEOUT_MS = 10_000;
const DEFAULT_MAX_ATTEMPTS = 3;
const DEFAULT_BASE_DELAY_MS = 200;
const DEFAULT_MAX_DELAY_MS = 2_000;

function clampInteger(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(Math.max(Math.trunc(value), min), max);
}

export function parseRetryAfterMs(value: string | null, nowMs: number = Date.now()): number | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    return null;
  }
  if (/^\d+$/.test(trimmed)) {
    return Number(trimmed) * 1000;
  }
  const timestamp = Date.parse(trimmed);
  if (!Number.isFinite(timestamp)) {
    return null;
  }
  return Math.max(0, timestamp - nowMs);
}

export function computeBackoffDelayMs(
  attempt: number,
  baseDelayMs: number = DEFAULT_BASE_DELAY_MS,
  maxDelayMs: number = DEFAULT_MAX_DELAY_MS,
  randomImpl: () => number = Math.random,
): number {
  const exponent = Math.max(0, attempt - 1);
  const cap = Math.min(maxDelayMs, baseDelayMs * 2 ** exponent);
  const roll = Math.min(Math.max(randomImpl(), 0), 1);
  return Math.round(roll * cap);
}

interface TimeoutSignal {
  signal: AbortSignal;
  cleanup: () => void;
  didTimeout: () => boolean;
}

function createTimeoutSignal(callerSignal: AbortSignal | null | undefined, timeoutMs: number): TimeoutSignal {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error('Request timed out'));
  }, timeoutMs);
  if (typeof timer === 'object' && timer !== null && 'unref' in timer && typeof timer.unref === 'function') {
    timer.unref();
  }

  const onCallerAbort = (): void => {
    controller.abort(callerSignal?.reason);
  };

  if (callerSignal) {
    if (callerSignal.aborted) {
      onCallerAbort();
    } else {
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      callerSignal?.removeEventListener('abort', onCallerAbort);
    },
    didTimeout: () => timedOut,
  };
}

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export async function requestWithRetry(
  input: string | URL,
  init: RequestInit = {},
  options: HttpClientOptions = {},
): Promise<Response> {
  const fetchImpl: FetchLike = options.fetchImpl ?? ((url, requestInit) => fetch(url, requestInit));
  const sleepImpl = options.sleepImpl ?? defaultSleep;
  const randomImpl = options.randomImpl ?? Math.random;
  const requestTimeoutMs = clampInteger(options.requestTimeoutMs ?? DEFAULT_TIMEOUT_MS, 1, 120_000);
  const maxDelayMs = clampInteger(options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS, 0, 60_000);
  const baseDelayMs = clampInteger(options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS, 0, maxDelayMs);
  const retryStatuses = new Set(options.retryStatuses ?? DEFAULT_RETRY_STATUSES);

  const method = (init.method ?? 'GET').toUpperCase();
  const canRetry = IDEMPOTENT_METHODS.has(method) || options.allowNonIdempotent === true;
  const maxAttempts = canRetry ? clampInteger(options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS, 1, 10) : 1;
  const callerSignal = init.signal;

  const computeDelay = (attempt: number): number =>
    computeBackoffDelayMs(attempt, baseDelayMs, maxDelayMs, randomImpl);

  let lastError: HttpClientError | undefined;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (callerSignal?.aborted) {
      throw new HttpClientError('HTTP_ABORTED', 'Request was aborted by the caller.', {
        retryable: false,
        cause: callerSignal.reason,
      });
    }

    const timeout = createTimeoutSignal(callerSignal, requestTimeoutMs);
    try {
      const response = await fetchImpl(input, { ...init, signal: timeout.signal });
      timeout.cleanup();

      const shouldRetry =
        canRetry && attempt < maxAttempts && retryStatuses.has(response.status);
      if (!shouldRetry) {
        return response;
      }

      const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after'));
      try {
        await response.body?.cancel();
      } catch {
        // Body cancellation is best-effort before retrying.
      }

      const delayMs =
        retryAfterMs !== null ? Math.min(maxDelayMs, retryAfterMs) : computeDelay(attempt);
      await sleepImpl(delayMs);
    } catch (error) {
      timeout.cleanup();

      if (callerSignal?.aborted) {
        throw new HttpClientError('HTTP_ABORTED', 'Request was aborted by the caller.', {
          retryable: false,
          cause: callerSignal.reason,
        });
      }

      const isTimeout = timeout.didTimeout();
      lastError = isTimeout
        ? new HttpClientError('HTTP_TIMEOUT', `Request timed out after ${requestTimeoutMs} ms.`, {
            retryable: true,
            cause: error,
          })
        : new HttpClientError('HTTP_NETWORK_ERROR', 'Network request failed.', {
            retryable: true,
            cause: error,
          });

      if (attempt >= maxAttempts) {
        throw lastError;
      }
      await sleepImpl(computeDelay(attempt));
    }
  }

  throw lastError ?? new HttpClientError('HTTP_NETWORK_ERROR', 'Network request failed.');
}
