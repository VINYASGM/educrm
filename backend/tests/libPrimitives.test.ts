import { describe, expect, it } from 'vitest';
import { z, ZodError } from 'zod';
import {
  PROBLEM_CONTENT_TYPE,
  ProblemError,
  buildProblem,
  toProblemResponse,
} from '../src/lib/errors.js';
import {
  computeBackoffDelayMs,
  parseRetryAfterMs,
  requestWithRetry,
  HttpClientError,
} from '../src/lib/httpClient.js';
import {
  MAX_PAGE_LIMIT,
  decodeCursor,
  encodeCursor,
  invalidCursorError,
  parseLimit,
  parsePagination,
} from '../src/lib/pagination.js';

describe('RFC 9457 problem helpers', () => {
  it('builds application/problem+json payloads', () => {
    const body = buildProblem(403, 'export-denied', 'Bulk export is disabled.', {
      instance: '/api/v1/leads/export',
      errors: [{ field: 'format', message: 'CSV export is not permitted.' }],
    });
    expect(body).toEqual({
      type: '/problems/export-denied',
      title: 'Forbidden',
      status: 403,
      detail: 'Bulk export is disabled.',
      instance: '/api/v1/leads/export',
      errors: [{ field: 'format', message: 'CSV export is not permitted.' }],
    });
  });

  it('maps ProblemError instances without leaking internals', () => {
    const error = new ProblemError(409, 'opted-out', 'Recipient has opted out.');
    const response = toProblemResponse(error, '/api/v1/leads/tok_1/messages');
    expect(response.statusCode).toBe(409);
    expect(response.headers['content-type']).toBe(PROBLEM_CONTENT_TYPE);
    expect(response.body).toMatchObject({
      type: '/problems/opted-out',
      title: 'Conflict',
      status: 409,
      detail: 'Recipient has opted out.',
      instance: '/api/v1/leads/tok_1/messages',
    });
  });

  it('maps Zod errors to 422 with field list', () => {
    const schema = z.object({ name: z.string().min(2), limit: z.number().int() });
    const parsed = schema.safeParse({ name: '', limit: 'x' });
    expect(parsed.success).toBe(false);
    const response = toProblemResponse(parsed.error as ZodError, '/api/v1/leads');
    expect(response.statusCode).toBe(422);
    expect(response.body.title).toBe('Validation Failed');
    expect(response.body.errors?.map((entry) => entry.field)).toEqual(['name', 'limit']);
  });

  it('never leaks SQL, stack traces, or raw error messages on unknown failures', () => {
    const dbError = new Error(
      'select * from pii_vault where ciphertext = $1 failed: relation "pii_vault" does not exist',
    );
    const response = toProblemResponse(dbError, '/api/v1/leads');
    const serialized = JSON.stringify(response.body);
    expect(response.statusCode).toBe(500);
    expect(serialized).not.toContain('pii_vault');
    expect(serialized).not.toContain('select');
    expect(serialized).not.toContain('stack');
    expect(serialized).not.toContain(dbError.message);
    expect(serialized).not.toContain('.ts');
  });

  it('maps Fastify-style status carriers to safe generic problems', () => {
    const response = toProblemResponse({ statusCode: 413, message: 'raw body rejected: select ...' });
    expect(response.statusCode).toBe(413);
    expect(response.body.type).toBe('/problems/payload-too-large');
    expect(JSON.stringify(response.body)).not.toContain('select');
  });
});

describe('cursor pagination helpers', () => {
  it('caps limits at 50 and clamps to at least 1', () => {
    expect(parseLimit(undefined)).toBe(20);
    expect(parseLimit('10')).toBe(10);
    expect(parseLimit('500')).toBe(MAX_PAGE_LIMIT);
    expect(parseLimit(MAX_PAGE_LIMIT)).toBe(MAX_PAGE_LIMIT);
    expect(parseLimit(0)).toBe(1);
    expect(parseLimit(-10)).toBe(1);
    expect(parseLimit('abc')).toBe(20);
    expect(parseLimit('12.9')).toBe(12);
    expect(parseLimit(500, 200)).toBe(50);
  });

  it('round-trips opaque cursors', () => {
    const payload = { k: '2026-12-26T10:00:00.000Z', id: 'tok_8f2a9c' };
    const cursor = encodeCursor(payload);
    expect(cursor).not.toContain('tok_8f2a9c');
    expect(decodeCursor(cursor)).toEqual(payload);
    expect(parsePagination({ limit: '500', cursor })).toEqual({
      limit: 50,
      cursor: payload,
    });
    expect(parsePagination({})).toEqual({ limit: 20, cursor: null });
  });

  it('rejects tampered, non-canonical, or malformed cursors', () => {
    const cursor = encodeCursor({ k: 'a', id: 'tok_1' });
    for (const bad of ['', cursor + 'x', 'not-base64url!!', Buffer.from('{"k":1}').toString('base64url')]) {
      expect(() => decodeCursor(bad)).toThrow(ProblemError);
    }
    expect(() => parsePagination({ cursor: 42 })).toThrow(ProblemError);
    expect(() => parsePagination({ cursor: encodeCursor({ k: 'a', id: 'b' }) + ' ' })).toThrow(
      ProblemError,
    );
    const error = invalidCursorError();
    expect(error.status).toBe(400);
    expect(error.code).toBe('invalid-cursor');
  });

  it('rejects extra cursor fields', () => {
    const extra = Buffer.from(JSON.stringify({ k: 'a', id: 'b', admin: true })).toString('base64url');
    expect(() => decodeCursor(extra)).toThrow(ProblemError);
  });
});

describe('outbound HTTP client helper', () => {
  it('retries idempotent requests on retryable statuses with injected sleep', async () => {
    const calls: Array<{ method: string | undefined }> = [];
    const sleeps: number[] = [];
    const fetchImpl = async (_url: string | URL, init?: RequestInit): Promise<Response> => {
      calls.push({ method: init?.method });
      if (calls.length === 1) {
        return new Response('busy', { status: 503 });
      }
      return new Response('ok', { status: 200 });
    };

    const response = await requestWithRetry(
      'https://example.test/resource',
      { method: 'GET' },
      {
        fetchImpl,
        sleepImpl: async (ms) => {
          sleeps.push(ms);
        },
        randomImpl: () => 0.5,
        baseDelayMs: 200,
        maxDelayMs: 2_000,
      },
    );

    expect(response.status).toBe(200);
    expect(calls).toHaveLength(2);
    expect(sleeps).toEqual([100]);
  });

  it('never retries non-idempotent POST unless explicitly allowed', async () => {
    let calls = 0;
    const fetchImpl = async (): Promise<Response> => {
      calls += 1;
      return new Response('busy', { status: 503 });
    };
    const response = await requestWithRetry(
      'https://example.test/hook',
      { method: 'POST', body: '{}' },
      { fetchImpl, sleepImpl: async () => undefined },
    );
    expect(response.status).toBe(503);
    expect(calls).toBe(1);
  });

  it('retries network errors and throws after attempts are exhausted', async () => {
    let calls = 0;
    const sleeps: number[] = [];
    const flaky = async (): Promise<Response> => {
      calls += 1;
      throw new TypeError('fetch failed');
    };
    await expect(
      requestWithRetry(
        'https://example.test/resource',
        { method: 'GET' },
        {
          fetchImpl: flaky,
          maxAttempts: 3,
          sleepImpl: async (ms) => {
            sleeps.push(ms);
          },
          randomImpl: () => 0.5,
          baseDelayMs: 100,
          maxDelayMs: 1_000,
        },
      ),
    ).rejects.toMatchObject({ name: 'HttpClientError', code: 'HTTP_NETWORK_ERROR', retryable: true });
    expect(calls).toBe(3);
    expect(sleeps).toEqual([50, 100]);
  });

  it('returns the last retryable response when attempts run out', async () => {
    let calls = 0;
    const fetchImpl = async (): Promise<Response> => {
      calls += 1;
      return new Response('down', { status: 502 });
    };
    const response = await requestWithRetry(
      'https://example.test/resource',
      {},
      { fetchImpl, maxAttempts: 2, sleepImpl: async () => undefined },
    );
    expect(response.status).toBe(502);
    expect(calls).toBe(2);
  });

  it('honors Retry-After capped by maxDelayMs', async () => {
    const sleeps: number[] = [];
    let calls = 0;
    const fetchImpl = async (): Promise<Response> => {
      calls += 1;
      if (calls === 1) {
        return new Response('slow down', { status: 429, headers: { 'retry-after': '1' } });
      }
      return new Response('ok', { status: 200 });
    };
    const response = await requestWithRetry(
      'https://example.test/resource',
      {},
      {
        fetchImpl,
        sleepImpl: async (ms) => {
          sleeps.push(ms);
        },
        maxDelayMs: 500,
      },
    );
    expect(response.status).toBe(200);
    expect(sleeps).toEqual([500]);
  });

  it('enforces a bounded request timeout', async () => {
    const hangingFetch = (_url: string | URL, init?: RequestInit): Promise<Response> =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason ?? new Error('aborted')));
      });

    await expect(
      requestWithRetry(
        'https://example.test/slow',
        {},
        { fetchImpl: hangingFetch, requestTimeoutMs: 10, maxAttempts: 1 },
      ),
    ).rejects.toMatchObject({ code: 'HTTP_TIMEOUT', retryable: true });
  });

  it('does not retry when the caller aborts', async () => {
    const controller = new AbortController();
    controller.abort(new Error('cancelled'));
    let called = false;
    const fetchImpl = async (): Promise<Response> => {
      called = true;
      return new Response('ok');
    };
    await expect(
      requestWithRetry('https://example.test/resource', { signal: controller.signal }, { fetchImpl }),
    ).rejects.toBeInstanceOf(HttpClientError);
    expect(called).toBe(false);
  });

  it('computes full-jitter backoff and parses Retry-After', () => {
    expect(computeBackoffDelayMs(1, 200, 2_000, () => 0.5)).toBe(100);
    expect(computeBackoffDelayMs(2, 200, 2_000, () => 0.5)).toBe(200);
    expect(computeBackoffDelayMs(10, 200, 2_000, () => 1)).toBe(2_000);
    expect(computeBackoffDelayMs(1, 200, 2_000, () => 0)).toBe(0);

    expect(parseRetryAfterMs('2')).toBe(2_000);
    expect(parseRetryAfterMs('')).toBeNull();
    expect(parseRetryAfterMs('garbage')).toBeNull();
    expect(parseRetryAfterMs(new Date(10_000).toUTCString(), 4_000)).toBe(6_000);
  });
});
