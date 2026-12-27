import Fastify from 'fastify';
import type { Pool as PgPool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { createAdapterRegistry } from '../src/adapters/registry.js';
import { createEphemeralSandboxStorage } from '../src/adapters/storage/ephemeralSandboxStorage.js';
import { listWhatsappTemplates } from '../src/modules/templates/templateService.js';
import { sendMessage } from '../src/modules/messaging/messagingService.js';
import { undoDisposition } from '../src/modules/messaging/callService.js';
import { createWaCoalescer } from '../src/modules/messaging/waCoalescer.js';
import { mediaRoutes } from '../src/modules/messaging/mediaRoutes.js';
import { messagingRoutes } from '../src/modules/messaging/routes.js';
import { errorHandlerPlugin } from '../src/plugins/errorHandler.js';
import { rlsContextPlugin } from '../src/plugins/rlsContext.js';
import type { AuthContext } from '../src/plugins/authContext.js';
import { ProblemError } from '../src/lib/errors.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const RIYA_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const LEAD_ID = '12345678-1234-4234-8234-123456789012';
const DOC_ID = '22222222-2222-4222-8222-222222222222';

const riyaAuth: AuthContext = {
  sessionId: 'sess-1',
  tenantId: TENANT_ID,
  userId: RIYA_ID,
  userName: 'Riya Sharma',
  role: 'counsellor',
  pod: 'Pod A',
  deviceId: 'dev-1',
  workstationId: 'BLR-DESK-14',
  postureState: 'verified',
  ipMasked: '103.21.•••.42',
};

function makeLeadRow(overrides: Record<string, unknown> = {}) {
  return {
    id: LEAD_ID,
    tenant_id: TENANT_ID,
    token: 'tok_8f2a9c',
    owner_id: RIYA_ID,
    owner_pod: 'Pod A',
    lifecycle_state: 'active',
    wa_window_expires_at: new Date('2026-12-26T14:00:00.000Z'),
    opted_out: false,
    ...overrides,
  };
}

describe('adapters and storage', () => {
  it('registers all 7 mock channel adapters and deterministic ephemeral storage', async () => {
    const registry = createAdapterRegistry('mock');
    const channels = ['voice', 'whatsapp', 'sms', 'email', 'web_chat', 'video', 'walk_in'] as const;
    for (const ch of channels) {
      const res = await registry.get(ch).send({
        tenantId: TENANT_ID,
        leadToken: 'tok_8f2a9c',
        body: 'Test message',
      });
      expect(res.providerMessageId).toContain(ch);
      expect(['sent', 'delivered']).toContain(res.status);
    }

    const storage = createEphemeralSandboxStorage();
    const doc = await storage.getDocument('sandbox/docs/tok_8f2a9c/marksheet.pdf');
    expect(doc.contentType).toBe('application/pdf');
    expect(doc.data.byteLength).toBeGreaterThan(0);

    const audio = await storage.getAudio('sandbox/audio/ev-102.wav');
    expect(audio.contentType).toBe('audio/wav');
    expect(audio.data.byteLength).toBeGreaterThan(44);
  });

  it('flags WA templates unused >= 75 days with decayWarning', async () => {
    const now = new Date('2026-12-26T12:00:00.000Z');
    const client = {
      query: vi.fn(async () => ({
        rows: [
          {
            id: 'wt-1',
            name: 'fresh_tpl',
            category: 'Utility',
            body: 'Hi {{1}}',
            last_used_at: new Date(now.getTime() - 4 * 86_400_000),
          },
          {
            id: 'wt-3',
            name: 'stale_tpl',
            category: 'Utility',
            body: 'Hi {{1}}',
            last_used_at: new Date(now.getTime() - 76 * 86_400_000),
          },
        ],
      })),
    } as unknown as PoolClient;

    const list = await listWhatsappTemplates(client, TENANT_ID, now);
    expect(list[0]?.decayWarning).toBe(false);
    expect(list[1]?.decayWarning).toBe(true);
    expect(list[1]?.lastUsedDaysAgo).toBe(76);
  });
});

describe('messaging guardrails', () => {
  it('blocks freeform WhatsApp after 24h CSW expires (422) and allows approved template', async () => {
    const now = new Date('2026-12-26T12:00:00.000Z');
    const expiredRow = makeLeadRow({ wa_window_expires_at: new Date('2026-12-26T10:00:00.000Z') });
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM leads l')) return { rows: [expiredRow], rowCount: 1 };
        if (sql.includes('INSERT INTO channel_events')) return { rows: [{ id: 'ev-1' }], rowCount: 1 };
        if (sql.includes('INSERT INTO audit_log')) return { rows: [{ id: 'aud-1' }], rowCount: 1 };
        return { rows: [], rowCount: 0 };
      }),
    } as unknown as PoolClient;
    const registry = createAdapterRegistry('mock');

    const err = await sendMessage(
      client,
      riyaAuth,
      registry,
      { token: 'tok_8f2a9c', channel: 'whatsapp', body: 'Freeform reply', now },
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProblemError);
    expect((err as ProblemError).status).toBe(422);
    expect((err as ProblemError).code).toBe('wa-csw-expired');

    const ok = await sendMessage(client, riyaAuth, registry, {
      token: 'tok_8f2a9c',
      channel: 'whatsapp',
      body: 'Template message',
      templateName: 'fee_brochure_followup_v3',
      now,
    });
    expect(ok.channel).toBe('whatsapp');
    expect(ok.templateName).toBe('fee_brochure_followup_v3');
  });

  it('blocks SMS outside IST calling hours (422) or without valid DLT tokens (422)', async () => {
    const nightIst = new Date('2026-12-26T17:30:00.000Z'); // 23:00 IST
    const dayIst = new Date('2026-12-26T06:00:00.000Z'); // 11:30 IST
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM leads l')) return { rows: [makeLeadRow()], rowCount: 1 };
        return { rows: [], rowCount: 0 };
      }),
    } as unknown as PoolClient;
    const registry = createAdapterRegistry('mock');

    const offHoursErr = await sendMessage(client, riyaAuth, registry, {
      token: 'tok_8f2a9c',
      channel: 'sms',
      body: 'Admissions update at #url# or call #cbn#.',
      now: nightIst,
    }).catch((e: unknown) => e);
    expect(offHoursErr).toBeInstanceOf(ProblemError);
    expect((offHoursErr as ProblemError).status).toBe(422);
    expect((offHoursErr as ProblemError).code).toBe('outside-calling-hours');

    const badDltErr = await sendMessage(client, riyaAuth, registry, {
      token: 'tok_8f2a9c',
      channel: 'sms',
      body: 'Visit https://evil.com or call 9876543210',
      now: dayIst,
    }).catch((e: unknown) => e);
    expect(badDltErr).toBeInstanceOf(ProblemError);
    expect((badDltErr as ProblemError).status).toBe(422);
    expect((badDltErr as ProblemError).code).toBe('dlt-validation-failed');
  });

  it('blocks outbound messages to opted-out lead (409) and isolates internal_note from all adapters', async () => {
    const auditActions: unknown[] = [];
    const client = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('FROM leads l')) return { rows: [makeLeadRow({ opted_out: true })], rowCount: 1 };
        if (sql.includes('INSERT INTO channel_events')) return { rows: [{ id: 'ev-note' }], rowCount: 1 };
        if (sql.includes('INSERT INTO audit_log')) {
          auditActions.push(params?.[6]);
          return { rows: [{ id: 'aud-1' }], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }),
    } as unknown as PoolClient;
    const registry = createAdapterRegistry('mock');
    const spySend = vi.spyOn(registry.get('whatsapp'), 'send');

    const optOutErr = await sendMessage(client, riyaAuth, registry, {
      token: 'tok_8f2a9c',
      channel: 'whatsapp',
      body: 'Hi',
      templateName: 'fee_brochure_followup_v3',
    }).catch((e: unknown) => e);
    expect(optOutErr).toBeInstanceOf(ProblemError);
    expect((optOutErr as ProblemError).status).toBe(409);
    expect(spySend).not.toHaveBeenCalled();

    const note = await sendMessage(client, riyaAuth, registry, {
      token: 'tok_8f2a9c',
      channel: 'internal_note',
      body: 'Parent asked to call after 7 PM IST.',
    });
    expect(note.channel).toBe('internal_note');
    expect(spySend).not.toHaveBeenCalled();
    expect(auditActions).toContain('INTERNAL_NOTE_ADDED');
  });

  it('coalesces rapid WhatsApp messages and allows disposition undo only within 15 s', async () => {
    const coalescer = createWaCoalescer();
    coalescer.enqueue('tok_8f2a9c', 'Line 1', 1000);
    coalescer.enqueue('tok_8f2a9c', 'Line 2', 2000);
    expect(coalescer.flushDue(10_000, 15_000)).toEqual([]);
    expect(coalescer.flushDue(20_000, 15_000)).toEqual([
      { leadToken: 'tok_8f2a9c', combinedBody: 'Line 1\nLine 2', count: 2 },
    ]);

    const now = new Date('2026-12-26T12:00:00.000Z');
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM leads l')) return { rows: [makeLeadRow()], rowCount: 1 };
        if (sql.includes('DELETE FROM channel_events')) return { rows: [{ id: 'ev-disp' }], rowCount: 1 };
        return { rows: [], rowCount: 0 };
      }),
    } as unknown as PoolClient;

    const undone = await undoDisposition(client, riyaAuth, {
      token: 'tok_8f2a9c',
      eventId: 'ev-disp',
      savedAt: new Date(now.getTime() - 8_000),
      now,
    });
    expect(undone.undone).toBe(true);

    const staleErr = await undoDisposition(client, riyaAuth, {
      token: 'tok_8f2a9c',
      eventId: 'ev-disp',
      savedAt: new Date(now.getTime() - 20_000),
      now,
    }).catch((e: unknown) => e);
    expect(staleErr).toBeInstanceOf(ProblemError);
    expect((staleErr as ProblemError).status).toBe(409);
  });
});

describe('mediaRoutes fail-closed audit', () => {
  it('returns inline no-store doc preview on audit success and 503 when audit write fails', async () => {
    const makeApp = async (failAudit: boolean) => {
      const query = vi.fn(async (sql: string) => {
        const norm = sql.replace(/\s+/g, ' ').trim();
        if (norm === 'BEGIN' || norm === 'COMMIT' || norm === 'ROLLBACK' || norm.startsWith('SELECT set_config')) {
          return { rows: [], rowCount: 0 };
        }
        if (norm.includes('FROM leads l')) return { rows: [makeLeadRow()], rowCount: 1 };
        if (norm.includes('FROM doc_checklist')) {
          return { rows: [{ id: DOC_ID, label: 'Marksheet', storage_key: 'sandbox/docs/tok_8f2a9c/marksheet.pdf' }], rowCount: 1 };
        }
        if (failAudit && (norm.includes('pg_advisory_xact_lock') || norm.includes('INSERT INTO audit_log'))) {
          throw new Error('audit db down');
        }
        if (norm.includes('INSERT INTO audit_log')) return { rows: [{ id: 'aud-1' }], rowCount: 1 };
        return { rows: [], rowCount: 0 };
      });
      const pool = { connect: vi.fn(async () => ({ query, release: vi.fn() } as unknown as PoolClient)) } as unknown as PgPool;
      const app = Fastify({ logger: false });
      await app.register(errorHandlerPlugin);
      await app.register(rlsContextPlugin, { pool });
      app.addHook('onRequest', async (request) => {
        request.auth = riyaAuth;
        request.tenantContext = { tenantId: TENANT_ID, userId: RIYA_ID, role: 'counsellor' };
      });
      await app.register(mediaRoutes, { storage: createEphemeralSandboxStorage() });
      return app;
    };

    const okApp = await makeApp(false);
    const okRes = await okApp.inject({ method: 'GET', url: `/api/v1/leads/tok_8f2a9c/docs/${DOC_ID}/preview` });
    expect(okRes.statusCode).toBe(200);
    expect(okRes.headers['content-disposition']).toBe('inline');
    expect(okRes.headers['cache-control']).toBe('no-store');
    await okApp.close();

    const failApp = await makeApp(true);
    const failRes = await failApp.inject({ method: 'GET', url: `/api/v1/leads/tok_8f2a9c/docs/${DOC_ID}/preview` });
    expect(failRes.statusCode).toBe(503);
    expect(failRes.json()).toMatchObject({ type: '/problems/audit-unavailable', status: 503 });
    await failApp.close();
  });

  it('replays identical POST /messages when Idempotency-Key is reused and rejects payload mismatch', async () => {
    const store = new Map<string, { request_hash: string; response_status: number | null; response_body: unknown }>();
    let inserts = 0;

    const query = vi.fn(async (sql: string, params?: unknown[]) => {
      const norm = sql.replace(/\s+/g, ' ').trim();
      if (norm === 'BEGIN' || norm === 'COMMIT' || norm === 'ROLLBACK' || norm.startsWith('SELECT set_config')) {
        return { rows: [], rowCount: 0 };
      }
      if (norm.startsWith('INSERT INTO idempotency_keys')) {
        const k = `${String(params?.[1])}:${String(params?.[2])}`;
        if (store.has(k)) return { rows: [], rowCount: 0 };
        store.set(k, { request_hash: String(params?.[3]), response_status: null, response_body: null });
        return { rows: [{ inserted: 1 }], rowCount: 1 };
      }
      if (norm.includes('FROM idempotency_keys')) {
        const k = `${String(params?.[1])}:${String(params?.[2])}`;
        const row = store.get(k);
        return row ? { rows: [{ ...row, is_expired: false }], rowCount: 1 } : { rows: [], rowCount: 0 };
      }
      if (norm.startsWith('UPDATE idempotency_keys SET response_status')) {
        const k = `${String(params?.[1])}:${String(params?.[2])}`;
        const row = store.get(k);
        if (row) {
          row.response_status = Number(params?.[3]);
          row.response_body = JSON.parse(String(params?.[4]));
        }
        return { rows: [], rowCount: 1 };
      }
      if (norm.includes('FROM leads l')) {
        return { rows: [makeLeadRow()], rowCount: 1 };
      }
      if (norm.includes('INSERT INTO channel_events')) {
        inserts += 1;
        return { rows: [{ id: `ev-${inserts}` }], rowCount: 1 };
      }
      if (norm.includes('INSERT INTO audit_log')) {
        return { rows: [{ id: 'aud-1' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });

    const pool = { connect: vi.fn(async () => ({ query, release: vi.fn() } as unknown as PoolClient)) } as unknown as PgPool;
    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    await app.register(rlsContextPlugin, { pool });
    app.addHook('onRequest', async (request) => {
      request.auth = riyaAuth;
      request.tenantContext = { tenantId: TENANT_ID, userId: RIYA_ID, role: 'counsellor' };
    });
    await app.register(messagingRoutes, { registry: createAdapterRegistry('mock') });

    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/leads/tok_8f2a9c/messages',
      headers: { 'idempotency-key': 'idem-key-1' },
      payload: { channel: 'internal_note', body: 'Hello note' },
    });
    expect(first.statusCode).toBe(201);
    expect(first.json().id).toBe('ev-1');

    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/leads/tok_8f2a9c/messages',
      headers: { 'idempotency-key': 'idem-key-1' },
      payload: { channel: 'internal_note', body: 'Hello note' },
    });
    expect(replay.statusCode).toBe(201);
    expect(replay.headers['idempotency-replayed']).toBe('true');
    expect(replay.json().id).toBe('ev-1');
    expect(inserts).toBe(1);

    const conflict = await app.inject({
      method: 'POST',
      url: '/api/v1/leads/tok_8f2a9c/messages',
      headers: { 'idempotency-key': 'idem-key-1' },
      payload: { channel: 'internal_note', body: 'Different body' },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toMatchObject({ type: '/problems/idempotency-key-conflict' });
    await app.close();
  });
});
