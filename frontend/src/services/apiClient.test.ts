import { describe, expect, it, vi } from 'vitest';
import { asLeadToken } from '@/types/identity';
import {
  ApiError,
  COLD_START_TIMEOUT_MS,
  createApiClient,
  normalizeLeadRecord,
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

  it('sends CSRF token on webauthn/register/verify and omits body on register/options', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ challengeId: 'cid-1', options: { challenge: 'abc' } }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            deviceId: 'dev-1',
            label: 'BLR-DESK-14',
            passkeyType: 'Hardware WebAuthn',
            ipMasked: '103.21.•••.42',
            status: 'active',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );

    const client = createApiClient({
      fetchImpl: fetchMock as unknown as typeof fetch,
      getCsrfToken: () => 'csrf-reg',
    });

    const opts = await client.getWebAuthnRegisterOptions();
    expect(opts.challengeId).toBe('cid-1');
    const [optUrl, optInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(optUrl).toBe('/api/v1/auth/webauthn/register/options');
    expect(optInit.body).toBeUndefined();
    expect(new Headers(optInit.headers).get('x-csrf-token')).toBe('csrf-reg');

    const enrolled = await client.verifyWebAuthnRegister({
      challengeId: 'cid-1',
      label: 'BLR-DESK-14',
      response: {
        id: 'cred-1',
        rawId: 'cred-1',
        type: 'public-key',
        response: { clientDataJSON: 'Y2xpZW50', attestationObject: 'YXR0ZXN0' },
        clientExtensionResults: {},
      },
    });
    expect(enrolled.status).toBe('active');
    const [verUrl, verInit] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(verUrl).toBe('/api/v1/auth/webauthn/register/verify');
    expect(verInit.credentials).toBe('include');
    expect(new Headers(verInit.headers).get('x-csrf-token')).toBe('csrf-reg');
  });

  it('normalizes summary leads with fail-closed DPDP consent defaults', () => {
    const lead = normalizeLeadRecord({
      token: asLeadToken('tok_live1'),
      displayName: 'Test Student',
    });
    expect(lead.consent.enquiry).toBe(false);
    expect(lead.household).toEqual([]);
    expect(lead.docs).toEqual([]);
    expect(lead.snippets).toEqual([]);
    expect(lead.isDemoData).toBe(false);
  });
});
