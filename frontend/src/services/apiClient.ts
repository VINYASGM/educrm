import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/browser';
import type {
  AdmissionStage,
  AuditAction,
  AuditEntry,
  CalendarSlot,
  ChannelEvent,
  CpaChannelRow,
  DeviceRecord,
  DpdpLedgerRow,
  LeadRecord,
  UebaAlert,
} from '@/types/domain';
import type {
  OpaqueLeadToken,
  SecurityPostureState,
  SessionPosture,
  UserRole,
} from '@/types/identity';
import type { ChannelSendPayload, EduCrmAdapters } from './adapters';

export interface WebAuthnChallengeResponse<TOptions> {
  challengeId: string;
  options: TOptions;
}

export interface SessionInfoResponse {
  sessionId: string;
  actorId: string;
  actorName: string;
  role: UserRole;
  workstationId: string;
  egressIpMasked: string;
  postureState: SecurityPostureState;
  auditActive: boolean;
  csrfToken?: string;
}

export interface AuthSessionResponse extends SessionInfoResponse {
  csrfToken: string;
  authMethod?: 'password' | 'passkey';
}

export interface EnrolledDeviceResponse {
  deviceId: string;
  label: string;
  passkeyType: 'Hardware WebAuthn' | 'Platform TPM';
  ipMasked: string;
  status: 'active';
}

export interface BootstrapSessionResponse extends EnrolledDeviceResponse, AuthSessionResponse {}

export interface LivePodPulseRow {
  id: string;
  name: string;
  activeLeads: number;
  slaBreaches: number;
}

export interface LiveStuckLeadRow {
  token: string;
  displayName: string;
  stage: AdmissionStage;
  hoursUntouched: number;
  ownerName: string;
}

export interface WalkInSubmitPayload {
  displayName: string;
  programme: string;
  campus: string;
  language: LeadRecord['language'];
  phone: string;
  email: string;
  consentEnquiry: true;
  noticeVersion: string;
}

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
  getAuthSession: () => Promise<SessionInfoResponse>;
  loginWithPassword: (email: string, password: string) => Promise<AuthSessionResponse>;
  logout: () => Promise<{ loggedOut: boolean }>;
  getWebAuthnLoginOptions: (
    userCode: string,
  ) => Promise<WebAuthnChallengeResponse<PublicKeyCredentialRequestOptionsJSON>>;
  verifyWebAuthnLogin: (input: {
    challengeId: string;
    response: AuthenticationResponseJSON;
  }) => Promise<AuthSessionResponse>;
  getWebAuthnRegisterOptions: () => Promise<
    WebAuthnChallengeResponse<PublicKeyCredentialCreationOptionsJSON>
  >;
  verifyWebAuthnRegister: (input: {
    challengeId: string;
    label: string;
    response: RegistrationResponseJSON;
  }) => Promise<EnrolledDeviceResponse>;
  getWebAuthnBootstrapOptions: (input: {
    userCode: string;
    bootstrapToken: string;
  }) => Promise<WebAuthnChallengeResponse<PublicKeyCredentialCreationOptionsJSON>>;
  verifyWebAuthnBootstrap: (input: {
    challengeId: string;
    bootstrapToken: string;
    label: string;
    response: RegistrationResponseJSON;
  }) => Promise<BootstrapSessionResponse>;
  getLead: (token: OpaqueLeadToken) => Promise<Partial<LeadRecord> & { token: OpaqueLeadToken }>;
  updateLeadStage: (
    token: OpaqueLeadToken,
    stage: AdmissionStage,
    version: number,
  ) => Promise<{ token: OpaqueLeadToken; stage: AdmissionStage; version: number }>;
  addAlternateContact: (
    token: OpaqueLeadToken,
    phone: string,
  ) => Promise<{ token: OpaqueLeadToken; added: boolean; alternateCount: number; last4Hint: string }>;
  optOutLead: (
    token: OpaqueLeadToken,
  ) => Promise<{ token: OpaqueLeadToken; optedOut: boolean; suppressedHashCount: number }>;
  reassignLead: (
    token: OpaqueLeadToken,
    newOwnerId: string,
  ) => Promise<{ token: OpaqueLeadToken; ownerId: string; reassigned: boolean }>;
  startCall: (token: OpaqueLeadToken) => Promise<{ token: OpaqueLeadToken; status: string; masked: boolean }>;
  endCall: (
    token: OpaqueLeadToken,
    durationSec: number,
    summary: string,
  ) => Promise<{ eventId: string | null; token: OpaqueLeadToken; durationSec: number }>;
  saveDisposition: (
    token: OpaqueLeadToken,
    outcome: string,
    note: string,
  ) => Promise<{ eventId: string | null; token: OpaqueLeadToken; outcome: string; savedAt: string; undoWindowMs: number }>;
  undoDisposition: (
    token: OpaqueLeadToken,
    eventId: string,
    savedAt: string,
  ) => Promise<{ undone: boolean; eventId: string }>;
  submitWalkIn: (payload: WalkInSubmitPayload) => Promise<{ received: true; maskedPhone: string }>;
  listAudit: () => Promise<AuditEntry[]>;
  listDevices: () => Promise<DeviceRecord[]>;
  listDpdpLedger: () => Promise<DpdpLedgerRow[]>;
  listUebaAlerts: () => Promise<UebaAlert[]>;
  freezeUebaAlert: (id: string) => Promise<{ id: string; status: 'frozen' }>;
  requestFailover: (reason: string) => Promise<{ id: string; status: 'requested' }>;
  listCalendar: () => Promise<CalendarSlot[]>;
  getAnalyticsPulse: () => Promise<LivePodPulseRow[]>;
  getAnalyticsCpa: () => Promise<CpaChannelRow[]>;
  getAnalyticsStuck: () => Promise<LiveStuckLeadRow[]>;
}

export function normalizeLeadRecord(raw: Partial<LeadRecord>): LeadRecord {
  const lastActivityAt = raw.lastActivityAt ?? new Date().toISOString();
  const elapsedMs = Math.max(0, Date.now() - Date.parse(lastActivityAt));
  const lastTouchHoursAgo =
    typeof raw.lastTouchHoursAgo === 'number'
      ? raw.lastTouchHoursAgo
      : Math.round((elapsedMs / 3_600_000) * 10) / 10;

  return {
    token: raw.token as OpaqueLeadToken,
    displayName: raw.displayName ?? 'Unknown',
    programme: raw.programme ?? '',
    campus: raw.campus ?? '',
    language: raw.language ?? 'English',
    source: raw.source ?? 'Website Chat',
    stage: raw.stage ?? 'new',
    ownerId: raw.ownerId ?? '',
    ownerName: raw.ownerName ?? 'Unassigned',
    maskedPhone: raw.maskedPhone ?? ('' as LeadRecord['maskedPhone']),
    maskedEmail: raw.maskedEmail ?? ('' as LeadRecord['maskedEmail']),
    maskedGovtId: raw.maskedGovtId,
    phoneLast4Hint: raw.phoneLast4Hint ?? '',
    hasAlternateContact: Boolean(raw.hasAlternateContact),
    alternateCount: raw.alternateCount ?? 0,
    lastChannel: raw.lastChannel ?? 'whatsapp',
    lastActivityAt,
    lastTouchHoursAgo,
    slaDueAt: raw.slaDueAt,
    slaBreached: Boolean(raw.slaBreached),
    missedCall: Boolean(raw.missedCall),
    waWindowExpiresAt: raw.waWindowExpiresAt,
    nextFollowUpAt: raw.nextFollowUpAt,
    consent: raw.consent ?? {
      enquiry: false,
      promo: false,
      recording: false,
      isMinor: false,
      optedOut: false,
      noticeVersion: 'DPDP pending',
      updatedAt: lastActivityAt,
    },
    household: raw.household ?? [],
    docs: raw.docs ?? [],
    snippets: raw.snippets ?? [],
    version: raw.version,
    isDemoData: raw.isDemoData ?? false,
  };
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
    getAuthSession(): Promise<SessionInfoResponse> {
      return requestJson<SessionInfoResponse>('/api/v1/auth/session');
    },
    loginWithPassword(email: string, password: string): Promise<AuthSessionResponse> {
      return requestJson<AuthSessionResponse>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
    },
    logout(): Promise<{ loggedOut: boolean }> {
      return requestJson<{ loggedOut: boolean }>('/api/v1/auth/logout', { method: 'POST' });
    },
    getWebAuthnLoginOptions(userCode: string) {
      return requestJson<WebAuthnChallengeResponse<PublicKeyCredentialRequestOptionsJSON>>(
        '/api/v1/auth/webauthn/login/options',
        {
          method: 'POST',
          body: JSON.stringify({ userCode }),
        },
      );
    },
    verifyWebAuthnLogin(input) {
      return requestJson<AuthSessionResponse>('/api/v1/auth/webauthn/login/verify', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },
    getWebAuthnRegisterOptions() {
      return requestJson<WebAuthnChallengeResponse<PublicKeyCredentialCreationOptionsJSON>>(
        '/api/v1/auth/webauthn/register/options',
        { method: 'POST' },
      );
    },
    verifyWebAuthnRegister(input) {
      return requestJson<EnrolledDeviceResponse>('/api/v1/auth/webauthn/register/verify', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },
    getWebAuthnBootstrapOptions(input) {
      return requestJson<WebAuthnChallengeResponse<PublicKeyCredentialCreationOptionsJSON>>(
        '/api/v1/auth/webauthn/bootstrap/options',
        {
          method: 'POST',
          body: JSON.stringify(input),
        },
      );
    },
    verifyWebAuthnBootstrap(input) {
      return requestJson<BootstrapSessionResponse>('/api/v1/auth/webauthn/bootstrap/verify', {
        method: 'POST',
        body: JSON.stringify(input),
      });
    },
    async listLeads(): Promise<LeadRecord[]> {
      const res = await requestJson<{ items: Partial<LeadRecord>[] }>('/api/v1/leads');
      return res.items.map((item) => normalizeLeadRecord(item));
    },
    async getLead(token: OpaqueLeadToken) {
      return requestJson<Partial<LeadRecord> & { token: OpaqueLeadToken }>(
        `/api/v1/leads/${encodeURIComponent(token)}`,
      );
    },
    async listEvents(leadToken: OpaqueLeadToken): Promise<ChannelEvent[]> {
      const res = await requestJson<{ items: Partial<ChannelEvent>[] }>(
        `/api/v1/leads/${encodeURIComponent(leadToken)}/events`,
      );
      return res.items.map((ev) => ({
        id: ev.id ?? `ev_${Date.now()}`,
        leadToken: ev.leadToken ?? leadToken,
        channel: ev.channel ?? 'system',
        direction: ev.direction ?? 'system',
        author: ev.author ?? 'System',
        timestamp: ev.timestamp ?? new Date().toISOString(),
        body: ev.body ?? '',
        durationSec: ev.durationSec,
        waStatus: ev.waStatus,
        templateName: ev.templateName,
        meta: ev.meta,
      }));
    },
    updateLeadStage(token, stage, version) {
      return requestJson(`/api/v1/leads/${encodeURIComponent(token)}/stage`, {
        method: 'PATCH',
        idempotencyKey: makeIdempotencyKey(),
        body: JSON.stringify({ stage, version }),
      });
    },
    addAlternateContact(token, phone) {
      return requestJson(`/api/v1/leads/${encodeURIComponent(token)}/alternate-contacts`, {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
        body: JSON.stringify({ phone }),
      });
    },
    optOutLead(token) {
      return requestJson(`/api/v1/leads/${encodeURIComponent(token)}/consent/opt-out`, {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
      });
    },
    reassignLead(token, newOwnerId) {
      return requestJson(`/api/v1/leads/${encodeURIComponent(token)}/reassign`, {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
        body: JSON.stringify({ newOwnerId }),
      });
    },
    startCall(token) {
      return requestJson(`/api/v1/leads/${encodeURIComponent(token)}/calls/start`, {
        method: 'POST',
      });
    },
    endCall(token, durationSec, summary) {
      return requestJson(`/api/v1/leads/${encodeURIComponent(token)}/calls/end`, {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
        body: JSON.stringify({ durationSec, summary }),
      });
    },
    saveDisposition(token, outcome, note) {
      return requestJson(`/api/v1/leads/${encodeURIComponent(token)}/dispositions`, {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
        body: JSON.stringify({ outcome, note }),
      });
    },
    undoDisposition(token, eventId, savedAt) {
      return requestJson(`/api/v1/leads/${encodeURIComponent(token)}/dispositions`, {
        method: 'DELETE',
        body: JSON.stringify({ eventId, savedAt }),
      });
    },
    submitWalkIn(payload) {
      return requestJson('/api/v1/walk-in', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    async listAudit() {
      const res = await requestJson<{ items: AuditEntry[] }>('/api/v1/security/audit');
      return res.items;
    },
    async listDevices() {
      const res = await requestJson<{ items: DeviceRecord[] }>('/api/v1/security/devices');
      return res.items;
    },
    async listDpdpLedger() {
      const res = await requestJson<{ items: DpdpLedgerRow[] }>('/api/v1/security/dpdp');
      return res.items;
    },
    async listUebaAlerts() {
      const res = await requestJson<{ items: UebaAlert[] }>('/api/v1/security/ueba');
      return res.items;
    },
    freezeUebaAlert(id) {
      return requestJson(`/api/v1/security/ueba/${encodeURIComponent(id)}/freeze`, {
        method: 'POST',
      });
    },
    requestFailover(reason) {
      return requestJson('/api/v1/security/failover/request', {
        method: 'POST',
        idempotencyKey: makeIdempotencyKey(),
        body: JSON.stringify({ reason }),
      });
    },
    async listCalendar() {
      const res = await requestJson<{ items: CalendarSlot[] }>('/api/v1/calendar');
      return res.items;
    },
    async getAnalyticsPulse() {
      const res = await requestJson<{ items: LivePodPulseRow[] }>('/api/v1/analytics/pulse');
      return res.items;
    },
    async getAnalyticsCpa() {
      const res = await requestJson<{ items: CpaChannelRow[] }>('/api/v1/analytics/cpa');
      return res.items;
    },
    async getAnalyticsStuck() {
      const res = await requestJson<{ items: LiveStuckLeadRow[] }>('/api/v1/analytics/stuck');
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
