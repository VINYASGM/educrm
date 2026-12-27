import Fastify from 'fastify';
import type { Pool as PgPool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { errorHandlerPlugin } from '../src/plugins/errorHandler.js';
import {
  authContextPlugin,
  parseSessionCookie,
  requireAuth,
  SESSION_COOKIE_NAME,
} from '../src/plugins/authContext.js';
import { hashSecretToken } from '../src/plugins/csrf.js';
import { rlsContextPlugin } from '../src/plugins/rlsContext.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DEVICE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SESSION_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const RAW_TOKEN = 'raw-session-token-value-1234567890';
const CSRF_HASH = 'a'.repeat(64);

function createPoolWithSessionRow(row: Record<string, unknown> | undefined) {
  const query = vi.fn(async (sql: string, _params?: unknown[]) => {
    if (sql.includes('FROM sessions')) {
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }
    return { rows: [], rowCount: 0 };
  });
  const release = vi.fn();
  const client = { query, release } as unknown as PoolClient;
  const connect = vi.fn(async () => client);
  const pool = { connect } as unknown as PgPool;
  return { pool, query };
}

describe('authContextPlugin', () => {
  it('parses educrm_session cookie safely', () => {
    expect(parseSessionCookie(undefined)).toBeUndefined();
    expect(parseSessionCookie('other=1; theme=dark')).toBeUndefined();
    expect(parseSessionCookie(`theme=dark; ${SESSION_COOKIE_NAME}=abc123; foo=bar`)).toBe('abc123');
    expect(parseSessionCookie(`${SESSION_COOKIE_NAME}=`)).toBeUndefined();
  });

  it('populates request.auth, tenantContext, and csrfExpectedHash for a valid active session', async () => {
    const now = new Date('2026-12-26T12:00:00.000Z');
    const { pool, query } = createPoolWithSessionRow({
      session_id: SESSION_ID,
      tenant_id: TENANT_ID,
      user_id: USER_ID,
      user_name: 'Riya Sharma',
      role: 'counsellor',
      pod: 'Pod A',
      device_id: DEVICE_ID,
      workstation_label: 'BLR-DESK-14',
      device_status: 'active',
      user_is_active: true,
      csrf_hash: CSRF_HASH,
      posture_state: 'verified',
      ip_masked: '103.21.•••.42',
      expires_at: new Date('2026-12-26T20:00:00.000Z'),
      revoked_at: null,
    });

    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    await app.register(rlsContextPlugin, { pool });
    await app.register(authContextPlugin, { pool, defaultTenantId: TENANT_ID, now: () => now });

    app.get('/me', async (request) => {
      const auth = requireAuth(request);
      return {
        auth,
        tenantId: request.tenantContext?.tenantId,
        csrfExpectedHash: request.csrfExpectedHash,
      };
    });

    const res = await app.inject({
      method: 'GET',
      url: '/me',
      headers: { cookie: `${SESSION_COOKIE_NAME}=${RAW_TOKEN}` },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      auth: {
        sessionId: SESSION_ID,
        tenantId: TENANT_ID,
        userId: USER_ID,
        userName: 'Riya Sharma',
        role: 'counsellor',
        pod: 'Pod A',
        deviceId: DEVICE_ID,
        workstationId: 'BLR-DESK-14',
        postureState: 'verified',
      },
      tenantId: TENANT_ID,
      csrfExpectedHash: CSRF_HASH,
    });

    const lookupCall = query.mock.calls.find(([sql]) => String(sql).includes('FROM sessions'));
    expect(lookupCall?.[1]).toEqual([hashSecretToken(RAW_TOKEN)]);
    await app.close();
  });

  it('rejects missing, revoked, expired, inactive-user, or revoked-device sessions with 401', async () => {
    const now = new Date('2026-12-26T12:00:00.000Z');
    const scenarios: Array<{ label: string; row: Record<string, unknown> | undefined }> = [
      { label: 'not found', row: undefined },
      {
        label: 'revoked session',
        row: {
          session_id: SESSION_ID,
          tenant_id: TENANT_ID,
          user_id: USER_ID,
          user_name: 'Riya',
          role: 'counsellor',
          pod: 'Pod A',
          device_id: DEVICE_ID,
          workstation_label: 'BLR-DESK-14',
          device_status: 'active',
          user_is_active: true,
          csrf_hash: CSRF_HASH,
          posture_state: 'verified',
          ip_masked: '103.21.•••.42',
          expires_at: new Date('2026-12-26T20:00:00.000Z'),
          revoked_at: new Date('2026-12-26T11:55:00.000Z'),
        },
      },
      {
        label: 'expired session',
        row: {
          session_id: SESSION_ID,
          tenant_id: TENANT_ID,
          user_id: USER_ID,
          user_name: 'Riya',
          role: 'counsellor',
          pod: 'Pod A',
          device_id: DEVICE_ID,
          workstation_label: 'BLR-DESK-14',
          device_status: 'active',
          user_is_active: true,
          csrf_hash: CSRF_HASH,
          posture_state: 'verified',
          ip_masked: '103.21.•••.42',
          expires_at: new Date('2026-12-26T11:00:00.000Z'),
          revoked_at: null,
        },
      },
      {
        label: 'revoked device',
        row: {
          session_id: SESSION_ID,
          tenant_id: TENANT_ID,
          user_id: USER_ID,
          user_name: 'Riya',
          role: 'counsellor',
          pod: 'Pod A',
          device_id: DEVICE_ID,
          workstation_label: 'BLR-DESK-14',
          device_status: 'revoked',
          user_is_active: true,
          csrf_hash: CSRF_HASH,
          posture_state: 'verified',
          ip_masked: '103.21.•••.42',
          expires_at: new Date('2026-12-26T20:00:00.000Z'),
          revoked_at: null,
        },
      },
      {
        label: 'inactive user',
        row: {
          session_id: SESSION_ID,
          tenant_id: TENANT_ID,
          user_id: USER_ID,
          user_name: 'Riya',
          role: 'counsellor',
          pod: 'Pod A',
          device_id: DEVICE_ID,
          workstation_label: 'BLR-DESK-14',
          device_status: 'active',
          user_is_active: false,
          csrf_hash: CSRF_HASH,
          posture_state: 'verified',
          ip_masked: '103.21.•••.42',
          expires_at: new Date('2026-12-26T20:00:00.000Z'),
          revoked_at: null,
        },
      },
    ];

    for (const scenario of scenarios) {
      const { pool } = createPoolWithSessionRow(scenario.row);
      const app = Fastify({ logger: false });
      await app.register(errorHandlerPlugin);
      await app.register(rlsContextPlugin, { pool });
      await app.register(authContextPlugin, { pool, defaultTenantId: TENANT_ID, now: () => now });
      app.get('/protected', async (request) => requireAuth(request));

      const res = await app.inject({
        method: 'GET',
        url: '/protected',
        headers: { cookie: `${SESSION_COOKIE_NAME}=${RAW_TOKEN}` },
      });
      expect(res.statusCode, scenario.label).toBe(401);
      expect(res.headers['content-type'], scenario.label).toContain('application/problem+json');
      await app.close();
    }
  });
});
