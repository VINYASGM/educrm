import type { AuditAction, AuditEntry, ChannelEvent, LeadRecord } from '@/types/domain';
import type { OpaqueLeadToken, SessionPosture } from '@/types/identity';
import type { ChannelSendPayload, EduCrmAdapters } from './adapters';

export const COLD_START_TIMEOUT_MS = 75_000;
export const DEFAULT_WAKING_NOTICE_DELAY_MS = 2_500;

export function isLiveApiMode(): boolean {
  return import.meta.env.VITE_API_MODE === 'live';
}

export class ApiError extends Error {
  readonly status: number;
  readonly type: string;
  readonly title: string;
  readonly detail: string;

  constructor(input: { status: number; type: string; title: string; detail: string }) {
    super(input.detail);
    this.name = 'ApiError';
    this.status = input.status;
    this.type = input.type;
    this.title = input.title;
    this.detail = input.detail;
  }
}

export interface ApiClientOptions {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  getCsrfToken?: () => string | undefined;
  timeoutMs?: number;
  wakingNoticeDelayMs?: number;
  onWakingChange?: (waking: boolean) => void;
  getPosture?: () => SessionPosture;
  onAudit?: (
    action: AuditAction,
    summary: string,
    opts?: { leadToken?: OpaqueLeadToken; severity?: AuditEntry['severity'] },
  ) => void;
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export interface EduCrmApiClient extends EduCrmAdapters {
  requestJson: <T>(
    path: string,
    init?: RequestInit & { idempotencyKey?: string },
  ) => Promise<T>;
}

export function createApiClient(options: ApiClientOptions = {}): EduCrmApiClient {
  const baseUrl = (options.baseUrl ?? '').replace(/\/+$/, '');
  const fetchFn = options.fetchImpl ?? fetch;
  const timeoutMs = options.timeoutMs ?? COLD_START_TIMEOUT_MS;
  const wakingDelayMs = options.wakingNoticeDelayMs ?? DEFAULT_WAKING_NOTICE_DELAY_MS;

  const requestJson = async <T>(
    path: string,
    init: RequestInit & { idempotencyKey?: string } = {},
  ): Promise<T> => {
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    if (init.body !== undefined && !headers.has('content-type')) {
      headers.set('content-type', 'application/json');
    }
    if (MUTATING_METHODS.has(method)) {
      const csrf = options.getCsrfToken?.();
      if (csrf) {
        headers.set('x-csrf-token', csrf);
      }
      if (init.idempotencyKey !== undefined) {
        headers.set('idempotency-key', init.idempotencyKey);
      }
    }

    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), timeoutMs);
    let notifiedWaking = false;
    const wakeTimer =
      options.onWakingChange !== undefined
        ? setTimeout(() => {
            notifiedWaking = true;
            options.onWakingChange?.(true);
          }, wakingDelayMs)
        : undefined;

    try {
      const response = await fetchFn(`${baseUrl}${path}`, {
        ...init,
        method,
        headers,
        credentials: 'include',
        signal: controller.signal,
      });

      if (!response.ok) {
        let parsed: Partial<{ type: string; title: string; detail: string; status: number }> = {};
        try {
          parsed = (await response.json()) as typeof parsed;
        } catch {
          // keep fallback error fields
        }
        throw new ApiError({
          status: parsed.status ?? response.status,
          type: parsed.type ?? `/problems/http-${response.status}`,
          title: parsed.title ?? response.statusText,
          detail: parsed.detail ?? `Request failed with status ${response.status}.`,
        });
      }

      return (await response.json()) as T;
    } finally {
      clearTimeout(abortTimer);
      if (wakeTimer !== undefined) {
        clearTimeout(wakeTimer);
      }
      if (notifiedWaking) {
        options.onWakingChange?.(false);
      }
    }
  };

  return {
    requestJson,
    async listLeads(): Promise<LeadRecord[]> {
      const res = await requestJson<{ items: LeadRecord[] }>('/api/v1/leads');
      return res.items;
    },
    async listEvents(leadToken: OpaqueLeadToken): Promise<ChannelEvent[]> {
      const res = await requestJson<{ items: ChannelEvent[] }>(
        `/api/v1/leads/${encodeURIComponent(leadToken)}/events`,
      );
      return res.items;
    },
    async sendMessage(payload: ChannelSendPayload): Promise<ChannelEvent> {
      const res = await requestJson<{
        id: string | null;
        channel: ChannelEvent['channel'];
        status?: 'sent' | 'delivered';
        templateName?: string;
      }>(`/api/v1/leads/${encodeURIComponent(payload.leadToken)}/messages`, {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
        body: JSON.stringify({
          channel: payload.channel,
          body: payload.body,
          templateName: payload.templateName,
        }),
      });
      return {
        id: res.id ?? `srv_${Date.now()}`,
        leadToken: payload.leadToken,
        channel: res.channel,
        direction: res.channel === 'internal_note' ? 'internal' : 'outbound',
        author: 'You',
        timestamp: new Date().toISOString(),
        body: payload.body,
        waStatus: res.status,
        templateName: res.templateName,
      };
    },
    emitAudit(action, summary, opts) {
      options.onAudit?.(action, summary, opts);
    },
    getPosture() {
      if (!options.getPosture) {
        throw new Error('Posture provider not configured.');
      }
      return options.getPosture();
    },
  };
}
