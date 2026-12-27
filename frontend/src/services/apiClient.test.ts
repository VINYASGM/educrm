import { describe, expect, it, vi } from 'vitest';
import { asLeadToken } from '@/types/identity';
import {
  ApiError,
  COLD_START_TIMEOUT_MS,
  createApiClient,
} from './apiClient';

describe('apiClient', () => {
  it('sends credentials: include, X-CSRF-Token, and Idempotency-Key on sendMessage', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: 'ev-1',
          channel: 'whatsapp',
          status: 'delivered',
        }),
        { status: 201, headers: { 'content-type': 'application/json' } },
      ),
    );

    const client = createApiClient({
      fetchImpl: fetchMock as unknown as typeof fetch,
      getCsrfToken: () => 'csrf-abc',
      baseUrl: '',
    });

    const res = await client.sendMessage({
      leadToken: asLeadToken('tok_8f2a9c'),
      channel: 'whatsapp',
      body: 'Hello!',
    });

    expect(res.id).toBe('ev-1');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/v1/leads/tok_8f2a9c/messages');
    expect(init.credentials).toBe('include');
    const headers = new Headers(init.headers);
    expect(headers.get('x-csrf-token')).toBe('csrf-abc');
    expect(headers.get('idempotency-key')).toBeTruthy();
    expect(COLD_START_TIMEOUT_MS).toBe(75_000);
  });

  it('throws structured ApiError for RFC 9457 problem+json responses', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          type: '/problems/wa-csw-expired',
          title: 'Unprocessable Content',
          status: 422,
          detail: 'WhatsApp 24-hour customer service window has expired.',
        }),
        { status: 422, headers: { 'content-type': 'application/problem+json' } },
      ),
    );

    const client = createApiClient({
      fetchImpl: fetchMock as unknown as typeof fetch,
      getCsrfToken: () => 'csrf-abc',
    });

    const err = await client
      .sendMessage({
        leadToken: asLeadToken('tok_9c44df'),
        channel: 'whatsapp',
        body: 'Freeform',
      })
      .catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(422);
    expect((err as ApiError).type).toBe('/problems/wa-csw-expired');
  });

  it('emits waking state changes when a request takes longer than the wake threshold', async () => {
    vi.useFakeTimers();
    const wakingStates: boolean[] = [];
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          setTimeout(() => {
            resolve(
              new Response(JSON.stringify({ items: [] }), {
                status: 200,
                headers: { 'content-type': 'application/json' },
              }),
            );
          }, 4_000);
        }),
    );

    const client = createApiClient({
      fetchImpl: fetchMock as unknown as typeof fetch,
      wakingNoticeDelayMs: 1_500,
      onWakingChange: (waking) => wakingStates.push(waking),
    });

    const promise = client.listLeads();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(wakingStates).toEqual([true]);
    await vi.advanceTimersByTimeAsync(2_500);
    await promise;
    expect(wakingStates).toEqual([true, false]);
    vi.useRealTimers();
  });
});
