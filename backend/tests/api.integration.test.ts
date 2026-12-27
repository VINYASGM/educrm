import { createHmac } from 'node:crypto';
import type { Pool as PgPool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashSecretToken } from '../src/plugins/csrf.js';
import { SESSION_COOKIE_NAME } from '../src/plugins/authContext.js';
import { loadEnv } from '../src/config/env.js';
import { validEnv } from './helpers/envFixture.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const RIYA_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const KAVYA_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const DEVICE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SESSION_TOKEN = 'integration-session-token-1234567890';
const CSRF_TOKEN = 'integration-csrf-token-1234567890';
const CSRF_HASH = hashSecretToken(CSRF_TOKEN);
const PASS_ID = '77777777-7777-4777-8777-777777777777';
const LEAD_ID = '12345678-1234-4234-8234-123456789012';

function makeIntegrationPool(role: 'counsellor' | 'manager' | 'dpo', leadOwnerId = RIYA_ID) {
  const auditActions: unknown[] = [];
  const future = new Date(Date.now() + 8 * 3_600_000);
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    const norm = sql.replace(/\s+/g, ' ').trim();
    if (norm === 'BEGIN' || norm === 'COMMIT' || norm === 'ROLLBACK' || norm.startsWith('SELECT set_config') || norm.includes('pg_advisory_xact_lock')) {
      return { rows: [], rowCount: 0 };
    }
    if (norm.includes('FROM sessions s')) {
      return {
        rows: [
          {
            session_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
            tenant_id: TENANT_ID,
            user_id: RIYA_ID,
            user_name: 'Actor User',
            role,
            pod: role === 'counsellor' ? 'Pod A' : null,
            device_id: DEVICE_ID,
            workstation_label: 'BLR-DESK-14',
            device_status: 'active',
            user_is_active: true,
            csrf_hash: CSRF_HASH,
            posture_state: 'verified',
            ip_masked: '103.21.•••.42',
            expires_at: future,
            revoked_at: null,
          },
        ],
        rowCount: 1,
      };
    }
    if (norm.includes('FROM leads l')) {
      return {
        rows: [
          {
            id: LEAD_ID,
            tenant_id: TENANT_ID,
            token: 'tok_8f2a9c',
            display_name: 'Aarav Kulkarni',
            programme: 'Online MBA',
            campus: 'Bengaluru (Online)',
            language: 'Hinglish',
            source: 'Meta Ads',
            stage: 'counselling_done',
            owner_id: leadOwnerId,
            owner_name: 'Owner Name',
            owner_pod: 'Pod A',
            masked_phone: '+91 ••••••4821',
            masked_email: 'a•••@gmail.com',
            phone_last4_hint: '4821',
            has_alternate_contact: false,
            alternate_count: 0,
            last_channel: 'whatsapp',
            last_activity_at: new Date(),
            sla_breached: false,
            missed_call: false,
            lifecycle_state: 'active',
            version: 1,
            is_demo_data: true,
          },
        ],
        rowCount: 1,
      };
    }
    if (norm.includes('FROM failover_passes')) {
      return {
        rows: [{ id: PASS_ID, beneficiary_user_id: RIYA_ID, requester_user_id: RIYA_ID, status: 'requested' }],
        rowCount: 1,
      };
    }
    if (norm.includes('FROM pii_vault')) return { rows: [{ blind_hash: 'c'.repeat(64) }], rowCount: 1 };
    if (norm.includes('FROM suppression_blocklist')) return { rows: [], rowCount: 0 };
    if (norm.includes('FROM dpdp_ledger')) return { rows: [], rowCount: 0 };
    if (norm.includes('INSERT INTO dpdp_ledger')) return { rows: [{ id: 'dp-1' }], rowCount: 1 };
    if (norm.includes('INSERT INTO audit_log')) {
      auditActions.push(params?.[6]);
      return { rows: [{ id: 'aud-1' }], rowCount: 1 };
    }
    if (norm.includes('SELECT seq, entry_hash')) return { rows: [], rowCount: 0 };
    if (norm.includes('FROM users u')) {
      return { rows: [{ id: RIYA_ID, active_leads: 1, capacity_cap: 60, is_active: true, buddy_user_id: null }], rowCount: 1 };
    }
    if (norm.includes('INSERT INTO leads')) return { rows: [{ id: LEAD_ID }], rowCount: 1 };
    return { rows: [], rowCount: 0 };
  });
  const pool = { connect: vi.fn(async () => ({ query, release: vi.fn() } as unknown as PoolClient)), end: vi.fn() } as unknown as PgPool;
  return { pool, auditActions };
}

describe('full wired app API security integration', () => {
  it('enforces 401 unauthenticated, CSRF 403, BOLA 404, BFLA 403, and export block 403', async () => {
    const env = loadEnv(validEnv({ DEFAULT_TENANT_ID: TENANT_ID }));
    const { pool, auditActions } = makeIntegrationPool('counsellor', KAVYA_ID);
    const app = await buildApp({ env, logger: false, pool, checkDatabase: async () => undefined });

    const unauth = await app.inject({ method: 'GET', url: '/api/v1/leads' });
    expect(unauth.statusCode).toBe(401);

    const cookie = `${SESSION_COOKIE_NAME}=${SESSION_TOKEN}`;
    const csrfFail = await app.inject({
      method: 'POST',
      url: '/api/v1/leads/export',
      headers: { cookie },
    });
    expect(csrfFail.statusCode).toBe(403);
    expect(csrfFail.json()).toMatchObject({ type: '/problems/csrf-invalid' });

    const exportBlocked = await app.inject({
      method: 'POST',
      url: '/api/v1/leads/export',
      headers: { cookie, 'x-csrf-token': CSRF_TOKEN },
    });
    expect(exportBlocked.statusCode).toBe(403);
    expect(exportBlocked.json()).toMatchObject({ type: '/problems/export-denied' });
    expect(auditActions).toContain('EXPORT_DENIED');

    const bola = await app.inject({
      method: 'GET',
      url: '/api/v1/leads/tok_8f2a9c',
      headers: { cookie },
    });
    expect(bola.statusCode).toBe(404);

    const bflaAudit = await app.inject({
      method: 'GET',
      url: '/api/v1/security/audit',
      headers: { cookie },
    });
    expect(bflaAudit.statusCode).toBe(403);

    const bflaJobs = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/jobs/run',
      headers: { cookie, 'x-csrf-token': CSRF_TOKEN },
    });
    expect(bflaJobs.statusCode).toBe(403);

    const bflaErasure = await app.inject({
      method: 'POST',
      url: '/api/v1/security/dpdp/requests/tok_8f2a9c/erasure',
      headers: { cookie, 'x-csrf-token': CSRF_TOKEN },
    });
    expect(bflaErasure.statusCode).toBe(403);

    await app.close();
  });

  it('enforces dual-control failover, DPO erasure, catch-up jobs, and HMAC webhooks', async () => {
    const env = loadEnv(validEnv({ DEFAULT_TENANT_ID: TENANT_ID }));
    const { pool } = makeIntegrationPool('dpo', RIYA_ID);
    const app = await buildApp({ env, logger: false, pool, checkDatabase: async () => undefined });
    const headers = {
      cookie: `${SESSION_COOKIE_NAME}=${SESSION_TOKEN}`,
      'x-csrf-token': CSRF_TOKEN,
    };

    const selfApprove = await app.inject({
      method: 'POST',
      url: `/api/v1/security/failover/${PASS_ID}/approve`,
      headers,
    });
    expect(selfApprove.statusCode).toBe(403);
    expect(selfApprove.json()).toMatchObject({ type: '/problems/dual-control-required' });

    const erasure = await app.inject({
      method: 'POST',
      url: '/api/v1/security/dpdp/requests/tok_8f2a9c/erasure',
      headers,
    });
    expect(erasure.statusCode).toBe(200);
    expect(erasure.json()).toMatchObject({ state: 'Quarantined' });

    const jobs = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/jobs/run',
      headers,
    });
    expect(jobs.statusCode).toBe(200);

    const badWebhook = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/leads/Meta%20Ads',
      headers: { 'content-type': 'application/json', 'x-webhook-signature': 'bad' },
      payload: { displayName: 'X', programme: 'MBA', phone: '9876544821', email: 'x@example.com' },
    });
    expect(badWebhook.statusCode).toBe(401);

    const body = JSON.stringify({ displayName: 'X', programme: 'MBA', phone: '9876544821', email: 'x@example.com' });
    const sig = createHmac('sha256', env.webhookSigningSecret).update(body, 'utf8').digest('hex');
    const goodWebhook = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/leads/Meta%20Ads',
      headers: { 'content-type': 'application/json', 'x-webhook-signature': sig },
      payload: body,
    });
    expect(goodWebhook.statusCode).toBe(202);
    await app.close();
  });
});
