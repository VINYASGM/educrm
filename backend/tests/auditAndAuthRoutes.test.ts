import Fastify from 'fastify';
import type { Pool as PgPool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { errorHandlerPlugin } from '../src/plugins/errorHandler.js';
import { rlsContextPlugin } from '../src/plugins/rlsContext.js';
import { csrfPlugin, hashSecretToken } from '../src/plugins/csrf.js';
import type { AuthContext } from '../src/plugins/authContext.js';
import { auditRoutes } from '../src/modules/audit/routes.js';
import {
  computeAuditEntryHash,
  GENESIS_AUDIT_HASH,
} from '../src/modules/audit/auditService.js';
import { authRoutes } from '../src/modules/auth/routes.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TARGET_USER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const REPLACE_USER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const DEVICE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SESSION_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const PASS_ID = '77777777-7777-4777-8777-777777777777';
const ALERT_ID = '99999999-9999-4999-8999-999999999999';
const CSRF_TOKEN = 'valid-csrf-token-value-1234567890abcdef';

function makeAuth(role: AuthContext['role']): AuthContext {
  return {
    sessionId: SESSION_ID,
    tenantId: TENANT_ID,
    userId: USER_ID,
    userName: 'Test Actor',
    role,
    pod: role === 'counsellor' || role === 'team_lead' ? 'Pod A' : null,
    deviceId: DEVICE_ID,
    workstationId: 'BLR-SEC-01',
    postureState: 'verified',
    ipMasked: '103.21.•••.42',
  };
}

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

async function createTestApp(options: {
  auth?: AuthContext;
  pool: PgPool;
  demoMode?: boolean;
  allowDemoRoleSwitch?: boolean;
  nodeEnv?: 'development' | 'test' | 'production';
}) {
  const app = Fastify({ logger: false });
  await app.register(errorHandlerPlugin);
  await app.register(rlsContextPlugin, { pool: options.pool });
  app.addHook('onRequest', async (request) => {
    if (options.auth) {
      request.auth = options.auth;
      request.tenantContext = {
        tenantId: options.auth.tenantId,
        userId: options.auth.userId,
        role: options.auth.role,
      };
      request.csrfExpectedHash = hashSecretToken(CSRF_TOKEN);
    }
  });
  await app.register(csrfPlugin);
  await app.register(auditRoutes);
  await app.register(authRoutes, {
    demoMode: options.demoMode ?? false,
    allowDemoRoleSwitch: options.allowDemoRoleSwitch ?? false,
    secureCookies: (options.nodeEnv ?? 'test') === 'production',
  });
  return app;
}

describe('auditRoutes', () => {
  it('blocks unauthenticated (401) and counsellor/team_lead (403) access to /security/audit', async () => {
    const { pool } = makePool(() => ({ rows: [], rowCount: 0 }));

    const unauthApp = await createTestApp({ pool });
    const unauthRes = await unauthApp.inject({ method: 'GET', url: '/api/v1/security/audit' });
    expect(unauthRes.statusCode).toBe(401);
    await unauthApp.close();

    const counsellorApp = await createTestApp({ pool, auth: makeAuth('counsellor') });
    const forbiddenRes = await counsellorApp.inject({ method: 'GET', url: '/api/v1/security/audit' });
    expect(forbiddenRes.statusCode).toBe(403);
    const forbiddenVerify = await counsellorApp.inject({ method: 'GET', url: '/api/v1/security/audit/verify' });
    expect(forbiddenVerify.statusCode).toBe(403);
    await counsellorApp.close();
  });

  it('caps limit <= 50 on /security/audit and verifies hash chain on /security/audit/verify', async () => {
    const occurredAt = new Date('2026-12-26T12:00:00.000Z');
    const hash1 = computeAuditEntryHash(GENESIS_AUDIT_HASH, {
      tenantId: TENANT_ID,
      seq: 1,
      actorUserId: USER_ID,
      actorName: 'Arjun Verma',
      actorRole: 'dpo',
      workstationId: 'BLR-SEC-01',
      action: 'LEAD_OPENED',
      leadToken: 'tok_8f2a9c',
      summary: 'Opened lead.',
      severity: 'info',
      occurredAt,
    });
    const { pool, query } = makePool((sql) => {
      if (sql.includes('FROM audit_log')) {
        return {
          rows: [
            {
              id: '00000000-0000-4000-8000-000000000001',
              tenant_id: TENANT_ID,
              seq: 1,
              actor_user_id: USER_ID,
              actor_name: 'Arjun Verma',
              actor_role: 'dpo',
              workstation_id: 'BLR-SEC-01',
              action: 'LEAD_OPENED',
              lead_token: 'tok_8f2a9c',
              summary: 'Opened lead.',
              severity: 'info',
              prev_hash: GENESIS_AUDIT_HASH,
              entry_hash: hash1,
              occurred_at: occurredAt,
            },
          ],
          rowCount: 1,
        };
      }
      return { rows: [], rowCount: 0 };
    });

    const app = await createTestApp({ pool, auth: makeAuth('dpo') });
    const listRes = await app.inject({ method: 'GET', url: '/api/v1/security/audit?limit=500' });
    expect(listRes.statusCode).toBe(200);
    const listCall = query.mock.calls.find(([sql]) => String(sql).includes('LIMIT'));
    expect(listCall?.[1]).toContain(51); // MAX_PAGE_LIMIT (50) + 1 for nextCursor

    const verifyRes = await app.inject({ method: 'GET', url: '/api/v1/security/audit/verify' });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json()).toEqual({ valid: true, checkedCount: 1 });
    await app.close();
  });

  it('freezes a session from a UEBA alert via POST /api/v1/security/ueba/:id/freeze', async () => {
    const { pool } = makePool((sql) => {
      if (sql.includes('FROM ueba_alerts')) {
        return {
          rows: [
            {
              id: ALERT_ID,
              actor_user_id: TARGET_USER_ID,
              actor_name: 'Devika Menon',
              workstation_id: 'BLR-DESK-11',
              status: 'open',
            },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes('UPDATE sessions')) return { rows: [{ id: SESSION_ID }], rowCount: 1 };
      if (sql.includes('INSERT INTO audit_log')) return { rows: [{ id: 'aud-1' }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    });

    const app = await createTestApp({ pool, auth: makeAuth('dpo') });
    const res = await app.inject({
      method: 'POST',
      url: `/api/v1/security/ueba/${ALERT_ID}/freeze`,
      headers: { 'x-csrf-token': CSRF_TOKEN },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ alertId: ALERT_ID, status: 'frozen', revokedSessions: 1 });
    await app.close();
  });
});

describe('authRoutes', () => {
  it('returns session posture on GET /api/v1/auth/session and revokes + clears cookie on logout', async () => {
    const { pool } = makePool((sql) => {
      if (sql.includes('UPDATE sessions SET revoked_at')) return { rows: [], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });

    const app = await createTestApp({ pool, auth: makeAuth('counsellor') });
    const sessionRes = await app.inject({ method: 'GET', url: '/api/v1/auth/session' });
    expect(sessionRes.statusCode).toBe(200);
    expect(sessionRes.json()).toMatchObject({ role: 'counsellor', postureState: 'verified' });

    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { 'x-csrf-token': CSRF_TOKEN },
    });
    expect(logoutRes.statusCode).toBe(200);
    expect(String(logoutRes.headers['set-cookie'])).toContain('educrm_session=;');
    expect(String(logoutRes.headers['set-cookie'])).toContain('HttpOnly');
    expect(String(logoutRes.headers['set-cookie'])).toContain('SameSite=Strict');
    await app.close();
  });

  it('blocks /api/v1/auth/demo-role unless DEMO_MODE and ALLOW_DEMO_ROLE_SWITCH are enabled', async () => {
    const { pool } = makePool((sql) => {
      if (sql.includes('INSERT INTO audit_log')) return { rows: [{ id: 'aud-1' }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });

    const disabledApp = await createTestApp({
      pool,
      auth: makeAuth('counsellor'),
      demoMode: false,
      allowDemoRoleSwitch: false,
    });
    const denied = await disabledApp.inject({
      method: 'POST',
      url: '/api/v1/auth/demo-role',
      headers: { 'x-csrf-token': CSRF_TOKEN },
      payload: { role: 'manager' },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toMatchObject({ type: '/problems/demo-role-switch-disabled' });
    await disabledApp.close();
  });

  it('enforces manager role on offboard and dual-control on failover approve', async () => {
    const { pool } = makePool((sql) => {
      if (sql.includes('FROM failover_passes')) {
        return {
          rows: [{ id: PASS_ID, beneficiary_user_id: USER_ID, requester_user_id: USER_ID, status: 'requested' }],
          rowCount: 1,
        };
      }
      if (sql.includes('FROM users WHERE tenant_id = $1 AND id = $2 AND is_active = true')) {
        return { rows: [{ id: REPLACE_USER_ID, name: 'Kavya Iyer', is_active: true }], rowCount: 1 };
      }
      if (sql.includes('FROM users WHERE tenant_id = $1 AND id = $2')) {
        return { rows: [{ id: TARGET_USER_ID, name: 'Riya Sharma', is_active: true }], rowCount: 1 };
      }
      if (sql.includes('UPDATE sessions')) return { rows: [], rowCount: 1 };
      if (sql.includes('UPDATE devices')) return { rows: [], rowCount: 1 };
      if (sql.includes('UPDATE leads')) return { rows: [], rowCount: 2 };
      if (sql.includes('INSERT INTO audit_log')) return { rows: [{ id: 'aud-1' }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    });

    const counsellorApp = await createTestApp({ pool, auth: makeAuth('counsellor') });
    const offboardDenied = await counsellorApp.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${TARGET_USER_ID}/offboard`,
      headers: { 'x-csrf-token': CSRF_TOKEN },
      payload: { reassignToUserId: REPLACE_USER_ID },
    });
    expect(offboardDenied.statusCode).toBe(403);
    await counsellorApp.close();

    const managerApp = await createTestApp({ pool, auth: makeAuth('manager') });
    const selfApprove = await managerApp.inject({
      method: 'POST',
      url: `/api/v1/security/failover/${PASS_ID}/approve`,
      headers: { 'x-csrf-token': CSRF_TOKEN },
    });
    expect(selfApprove.statusCode).toBe(403);
    expect(selfApprove.json()).toMatchObject({ type: '/problems/dual-control-required' });

    const offboardOk = await managerApp.inject({
      method: 'POST',
      url: `/api/v1/admin/users/${TARGET_USER_ID}/offboard`,
      headers: { 'x-csrf-token': CSRF_TOKEN },
      payload: { reassignToUserId: REPLACE_USER_ID },
    });
    expect(offboardOk.statusCode).toBe(200);
    expect(offboardOk.json()).toMatchObject({
      userId: TARGET_USER_ID,
      reassignedToUserId: REPLACE_USER_ID,
      reassignedLeads: 2,
    });
    await managerApp.close();
  });
});
