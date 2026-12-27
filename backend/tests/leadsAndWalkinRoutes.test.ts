import { createHmac } from 'node:crypto';
import Fastify from 'fastify';
import type { Pool as PgPool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { errorHandlerPlugin } from '../src/plugins/errorHandler.js';
import { rlsContextPlugin } from '../src/plugins/rlsContext.js';
import { csrfPlugin, hashSecretToken } from '../src/plugins/csrf.js';
import type { AuthContext } from '../src/plugins/authContext.js';
import { leadRoutes } from '../src/modules/leads/routes.js';
import { leadWebhookRoutes, verifyWebhookSignature } from '../src/modules/leads/webhookRoutes.js';
import { walkinRoutes } from '../src/modules/walkin/routes.js';
import type { EncryptionKeyring } from '../src/lib/crypto.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const RIYA_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const LEAD_ID = '12345678-1234-4234-8234-123456789012';
const WEBHOOK_SECRET = 'webhook-signing-secret-0123456789abcdef';
const HMAC_KEY = Buffer.alloc(32, 0x55).toString('base64');
const KEYRING: EncryptionKeyring = {
  activeKeyVersion: '1',
  keys: { '1': Buffer.alloc(32, 0x44).toString('base64') },
};
const CSRF_TOKEN = 'csrf-token-value-1234567890abcdef';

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

function makePool(handler: (sql: string, params?: unknown[]) => { rows: unknown[]; rowCount?: number }) {
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    const norm = sql.replace(/\s+/g, ' ').trim();
    if (norm === 'BEGIN' || norm === 'COMMIT' || norm === 'ROLLBACK' || norm.startsWith('SELECT set_config')) {
      return { rows: [], rowCount: 0 };
    }
    return handler(norm, params);
  });
  const release = vi.fn();
  const client = { query, release } as unknown as PoolClient;
  const connect = vi.fn(async () => client);
  return { pool: { connect } as unknown as PgPool, query };
}

describe('leadRoutes', () => {
  it('blocks GET and POST /api/v1/leads/export with 403 and writes EXPORT_DENIED audit', async () => {
    const auditActions: unknown[] = [];
    const { pool } = makePool((sql, params) => {
      if (sql.includes('INSERT INTO audit_log')) {
        auditActions.push(params?.[6]);
        return { rows: [{ id: 'aud-1' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    });

    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    await app.register(rlsContextPlugin, { pool });
    app.addHook('onRequest', async (request) => {
      request.auth = riyaAuth;
      request.tenantContext = { tenantId: TENANT_ID, userId: RIYA_ID, role: 'counsellor' };
      request.csrfExpectedHash = hashSecretToken(CSRF_TOKEN);
    });
    await app.register(csrfPlugin);
    await app.register(leadRoutes, { keyring: KEYRING, hmacKey: HMAC_KEY });

    const getRes = await app.inject({ method: 'GET', url: '/api/v1/leads/export' });
    expect(getRes.statusCode).toBe(403);
    expect(getRes.json()).toMatchObject({ type: '/problems/export-denied', status: 403 });

    const postRes = await app.inject({
      method: 'POST',
      url: '/api/v1/leads/export',
      headers: { 'x-csrf-token': CSRF_TOKEN },
    });
    expect(postRes.statusCode).toBe(403);
    expect(auditActions).toEqual(['EXPORT_DENIED', 'EXPORT_DENIED']);
    await app.close();
  });
});

describe('leadWebhookRoutes', () => {
  it('verifies HMAC signatures in constant time and rejects tampered/missing signatures with 401', async () => {
    const body = JSON.stringify({
      displayName: 'Test Student',
      programme: 'Online MBA',
      phone: '9876544821',
      email: 'student@example.com',
    });
    const goodSig = createHmac('sha256', WEBHOOK_SECRET).update(body, 'utf8').digest('hex');
    expect(verifyWebhookSignature(body, goodSig, WEBHOOK_SECRET)).toBe(true);
    expect(verifyWebhookSignature(body, '0'.repeat(64), WEBHOOK_SECRET)).toBe(false);
    expect(verifyWebhookSignature(body, undefined, WEBHOOK_SECRET)).toBe(false);

    const { pool } = makePool((sql) => {
      if (sql.includes('FROM suppression_blocklist')) return { rows: [], rowCount: 0 };
      if (sql.includes('FROM pii_vault')) return { rows: [], rowCount: 0 };
      if (sql.includes('FROM users')) {
        return {
          rows: [{ id: RIYA_ID, active_leads: 2, capacity_cap: 60, is_active: true, buddy_user_id: null }],
          rowCount: 1,
        };
      }
      if (sql.includes('INSERT INTO leads')) return { rows: [{ id: LEAD_ID }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    });

    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    await app.register(rlsContextPlugin, { pool });
    await app.register(leadWebhookRoutes, {
      defaultTenantId: TENANT_ID,
      webhookSecret: WEBHOOK_SECRET,
      keyring: KEYRING,
      hmacKey: HMAC_KEY,
    });

    const rejected = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/leads/Meta%20Ads',
      headers: { 'content-type': 'application/json', 'x-webhook-signature': 'deadbeef' },
      payload: body,
    });
    expect(rejected.statusCode).toBe(401);

    const accepted = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/leads/Meta%20Ads',
      headers: { 'content-type': 'application/json', 'x-webhook-signature': goodSig },
      payload: body,
    });
    expect(accepted.statusCode).toBe(202);
    expect(accepted.json()).toMatchObject({ accepted: true, status: 'created' });
    expect(accepted.body).not.toContain('9876544821');
    await app.close();
  });
});

describe('walkinRoutes', () => {
  it('returns identical non-oracle masked acknowledgement for new, duplicate, and suppressed walk-ins', async () => {
    const rawPhone = '9876544821';
    const payload = {
      displayName: 'Walk-In Student',
      programme: 'B.Tech CSE',
      campus: 'Pune Main Campus',
      language: 'English',
      phone: rawPhone,
      email: 'walkin@example.com',
      consentEnquiry: true,
      noticeVersion: 'DPDP-R3 v2.1 (EN)',
    };

    const runScenario = async (mode: 'clean' | 'duplicate' | 'suppressed') => {
      const { pool } = makePool((sql) => {
        if (sql.includes('FROM suppression_blocklist')) {
          return mode === 'suppressed'
            ? { rows: [{ blind_hash: 'a'.repeat(64), reason: 'dpdp_erasure_sec12' }], rowCount: 1 }
            : { rows: [], rowCount: 0 };
        }
        if (sql.includes('FROM pii_vault')) {
          return mode === 'duplicate'
            ? { rows: [{ lead_id: LEAD_ID, token: 'tok_existing', lifecycle_state: 'active' }], rowCount: 1 }
            : { rows: [], rowCount: 0 };
        }
        if (sql.includes('FROM users')) {
          return {
            rows: [{ id: RIYA_ID, active_leads: 2, capacity_cap: 60, is_active: true, buddy_user_id: null }],
            rowCount: 1,
          };
        }
        if (sql.includes('INSERT INTO leads')) return { rows: [{ id: LEAD_ID }], rowCount: 1 };
        if (sql.includes('INSERT INTO audit_log')) return { rows: [{ id: 'aud-1' }], rowCount: 1 };
        return { rows: [], rowCount: 1 };
      });

      const app = Fastify({ logger: false });
      await app.register(errorHandlerPlugin);
      await app.register(rlsContextPlugin, { pool });
      await app.register(walkinRoutes, {
        defaultTenantId: TENANT_ID,
        keyring: KEYRING,
        hmacKey: HMAC_KEY,
      });

      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/walk-in',
        payload,
      });
      await app.close();
      return res;
    };

    const cleanRes = await runScenario('clean');
    const dupRes = await runScenario('duplicate');
    const supRes = await runScenario('suppressed');

    expect(cleanRes.statusCode).toBe(202);
    expect(dupRes.statusCode).toBe(202);
    expect(supRes.statusCode).toBe(202);

    const expectedShape = { received: true, maskedPhone: '+91 ••••••4821' };
    expect(cleanRes.json()).toMatchObject(expectedShape);
    expect(dupRes.json()).toMatchObject(expectedShape);
    expect(supRes.json()).toMatchObject(expectedShape);
    expect(cleanRes.body).not.toContain(rawPhone);
    expect(dupRes.body).not.toContain('tok_existing');
    expect(supRes.body).not.toContain('suppressed');
  });

  it('rejects reused walk-in clientBatchId when payload_hash differs and replays identical batch', async () => {
    const itemA = {
      displayName: 'Student One',
      programme: 'Online MBA',
      campus: 'Desk QR',
      language: 'English',
      phone: '9876544821',
      email: 'one@example.com',
      consentEnquiry: true,
      noticeVersion: 'DPDP-R3 v2.1 (EN)',
    };
    const itemB = { ...itemA, displayName: 'Different Student', phone: '9876544822' };

    const storedHashes = new Map<string, string>();
    const { pool } = makePool((sql, params) => {
      if (sql.includes('INSERT INTO offline_fair_batches')) {
        const batchId = String(params?.[1]);
        if (storedHashes.has(batchId)) {
          return { rows: [], rowCount: 0 };
        }
        storedHashes.set(batchId, String(params?.[3]));
        return { rows: [{ id: 'batch-1' }], rowCount: 1 };
      }
      if (sql.includes('SELECT payload_hash FROM offline_fair_batches')) {
        const hash = storedHashes.get(String(params?.[1]));
        return hash ? { rows: [{ payload_hash: hash }], rowCount: 1 } : { rows: [], rowCount: 0 };
      }
      if (sql.includes('FROM suppression_blocklist')) return { rows: [], rowCount: 0 };
      if (sql.includes('FROM pii_vault')) return { rows: [], rowCount: 0 };
      if (sql.includes('FROM users')) {
        return {
          rows: [{ id: RIYA_ID, active_leads: 2, capacity_cap: 60, is_active: true, buddy_user_id: null }],
          rowCount: 1,
        };
      }
      if (sql.includes('INSERT INTO leads')) return { rows: [{ id: LEAD_ID }], rowCount: 1 };
      if (sql.includes('INSERT INTO audit_log')) return { rows: [{ id: 'aud-1' }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    });

    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    await app.register(rlsContextPlugin, { pool });
    await app.register(walkinRoutes, {
      defaultTenantId: TENANT_ID,
      keyring: KEYRING,
      hmacKey: HMAC_KEY,
    });

    const first = await app.inject({
      method: 'POST',
      url: '/api/v1/walk-in/batch',
      payload: { clientBatchId: 'batch-abc-123', items: [itemA] },
    });
    expect(first.statusCode).toBe(202);
    expect(first.json()).toMatchObject({ alreadyProcessed: false, acceptedCount: 1 });

    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/walk-in/batch',
      payload: { clientBatchId: 'batch-abc-123', items: [itemA] },
    });
    expect(replay.statusCode).toBe(202);
    expect(replay.json()).toMatchObject({ alreadyProcessed: true, acceptedCount: 0 });

    const conflict = await app.inject({
      method: 'POST',
      url: '/api/v1/walk-in/batch',
      payload: { clientBatchId: 'batch-abc-123', items: [itemB] },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json()).toMatchObject({ type: '/problems/batch-id-conflict' });
    await app.close();
  });
});
