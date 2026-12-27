import Fastify from 'fastify';
import type { Pool as PgPool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { authRoutes } from '../src/modules/auth/routes.js';
import { hashPassword, resolveUserCode, verifyPassword } from '../src/modules/auth/passwordAuth.js';
import { csrfPlugin } from '../src/plugins/csrf.js';
import { errorHandlerPlugin } from '../src/plugins/errorHandler.js';
import { rlsContextPlugin } from '../src/plugins/rlsContext.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DEVICE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SESSION_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const SESSION_SECRET = 'session-secret-key-0123456789abcdef012345';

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
  return { pool: { connect } as unknown as PgPool };
}

describe('passwordAuth', () => {
  it('hashes and verifies passwords via constant-time scrypt and rejects invalid hashes', () => {
    const digest = hashPassword('StrongDemoPass!99');
    expect(digest.startsWith('scrypt:')).toBe(true);
    expect(verifyPassword('StrongDemoPass!99', digest)).toBe(true);
    expect(verifyPassword('wrong-password', digest)).toBe(false);
    expect(verifyPassword('', digest)).toBe(false);
    expect(verifyPassword('StrongDemoPass!99', 'not-a-hash')).toBe(false);
  });

  it('maps work emails and user codes cleanly', () => {
    expect(resolveUserCode('Riya.Sharma@educrm.local')).toBe('usr_riya');
    expect(resolveUserCode('meera.deshmukh@educrm.local')).toBe('usr_manager');
    expect(resolveUserCode('arjun.verma@educrm.local')).toBe('usr_arjun');
    expect(resolveUserCode('usr_vikram')).toBe('usr_vikram');
  });

  it('fails closed when disabled, rejects bad password with 401, and creates HttpOnly session on valid login', async () => {
    const auditActions: string[] = [];
    const { pool } = makePool((sql, params) => {
      if (sql.includes('FROM users')) {
        return {
          rows: [
            {
              id: USER_ID,
              tenant_id: TENANT_ID,
              code: 'usr_arjun',
              name: 'Arjun Verma',
              role: 'dpo',
              workstation_label: 'BLR-SEC-01',
              is_active: true,
            },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes('FROM failover_passes')) return { rows: [], rowCount: 0 };
      if (sql.includes('FROM devices')) return { rows: [], rowCount: 0 };
      if (sql.includes('INSERT INTO devices')) return { rows: [{ id: DEVICE_ID }], rowCount: 1 };
      if (sql.includes('INSERT INTO sessions')) return { rows: [{ id: SESSION_ID }], rowCount: 1 };
      if (sql.includes('INSERT INTO audit_log')) {
        if (typeof params?.[6] === 'string') auditActions.push(params[6]);
        return { rows: [{ id: 'aud-1' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    });

    const disabledApp = Fastify({ logger: false });
    await disabledApp.register(errorHandlerPlugin);
    await disabledApp.register(rlsContextPlugin, { pool });
    await disabledApp.register(csrfPlugin);
    await disabledApp.register(authRoutes, {
      demoMode: false,
      allowDemoRoleSwitch: false,
      isProduction: true,
      sessionSecret: SESSION_SECRET,
      secureCookies: true,
      defaultTenantId: TENANT_ID,
      officeIpAllowlist: ['0.0.0.0/0'],
    });
    const disabledRes = await disabledApp.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'arjun.verma@educrm.local', password: 'SomePassword!12' },
    });
    expect(disabledRes.statusCode).toBe(403);
    expect(disabledRes.json()).toMatchObject({ type: '/problems/password-login-disabled' });
    await disabledApp.close();

    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    await app.register(rlsContextPlugin, { pool });
    await app.register(csrfPlugin);
    await app.register(authRoutes, {
      demoMode: false,
      allowDemoRoleSwitch: false,
      isProduction: true,
      sessionSecret: SESSION_SECRET,
      loginPasswordHash: hashPassword('StrongDemoPass!99'),
      secureCookies: true,
      defaultTenantId: TENANT_ID,
      officeIpAllowlist: ['0.0.0.0/0'],
    });

    const bad = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'arjun.verma@educrm.local', password: 'wrong' },
    });
    expect(bad.statusCode).toBe(401);
    expect(bad.json()).toMatchObject({ type: '/problems/invalid-credentials' });

    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'arjun.verma@educrm.local', password: 'StrongDemoPass!99' },
    });
    expect(ok.statusCode).toBe(200);
    expect(String(ok.headers['set-cookie'])).toContain('educrm_session=');
    expect(String(ok.headers['set-cookie'])).toContain('HttpOnly');
    expect(String(ok.headers['set-cookie'])).toContain('SameSite=Strict');
    expect(ok.json()).toMatchObject({
      actorId: USER_ID,
      role: 'dpo',
      authMethod: 'password',
    });
    expect(typeof ok.json().csrfToken).toBe('string');
    expect(auditActions).toContain('LOGIN_SUCCEEDED');
    await app.close();
  });

  it('enforces per-role passwords when rolePasswordHashes is configured and falls back only when unset', async () => {
    const roleMap: Record<string, { id: string; code: string; name: string; role: string; workstation_label: string }> = {
      usr_riya: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1', code: 'usr_riya', name: 'Riya Sharma', role: 'counsellor', workstation_label: 'BLR-DESK-14' },
      usr_vikram: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2', code: 'usr_vikram', name: 'Vikram Nair', role: 'team_lead', workstation_label: 'BLR-LEAD-02' },
      usr_manager: { id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3', code: 'usr_manager', name: 'Anjali Menon', role: 'manager', workstation_label: 'BLR-MGR-01' },
      usr_arjun: { id: USER_ID, code: 'usr_arjun', name: 'Arjun Verma', role: 'dpo', workstation_label: 'BLR-SEC-01' },
    };
    const { pool } = makePool((sql, params) => {
      if (sql.includes('FROM users')) {
        const code = String(params?.[1] ?? '');
        const user = roleMap[code];
        return { rows: user ? [{ ...user, tenant_id: TENANT_ID, is_active: true }] : [], rowCount: user ? 1 : 0 };
      }
      if (sql.includes('FROM failover_passes')) return { rows: [], rowCount: 0 };
      if (sql.includes('FROM devices')) return { rows: [], rowCount: 0 };
      if (sql.includes('INSERT INTO devices')) return { rows: [{ id: DEVICE_ID }], rowCount: 1 };
      if (sql.includes('INSERT INTO sessions')) return { rows: [{ id: SESSION_ID }], rowCount: 1 };
      if (sql.includes('INSERT INTO audit_log')) return { rows: [{ id: 'aud-1' }], rowCount: 1 };
      return { rows: [], rowCount: 1 };
    });

    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    await app.register(rlsContextPlugin, { pool });
    await app.register(csrfPlugin);
    await app.register(authRoutes, {
      demoMode: false,
      allowDemoRoleSwitch: false,
      isProduction: true,
      sessionSecret: SESSION_SECRET,
      rolePasswordHashes: {
        counsellor: hashPassword('EduCRM-Counsellor!26'),
        team_lead: hashPassword('EduCRM-Lead!26'),
        dpo: hashPassword('EduCRM-DPO!26'),
      },
      loginPasswordHash: hashPassword('FallbackPass!26'),
      secureCookies: true,
      defaultTenantId: TENANT_ID,
      officeIpAllowlist: ['0.0.0.0/0'],
    });

    // Own role password succeeds
    const dpoOk = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'arjun.verma@educrm.local', password: 'EduCRM-DPO!26' },
    });
    expect(dpoOk.statusCode).toBe(200);
    expect(dpoOk.json()).toMatchObject({ role: 'dpo' });

    // Another role's password fails
    const crossRole = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'arjun.verma@educrm.local', password: 'EduCRM-Counsellor!26' },
    });
    expect(crossRole.statusCode).toBe(401);

    // Fallback hash does NOT override a configured role password
    const fallbackBlocked = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'riya.sharma@educrm.local', password: 'FallbackPass!26' },
    });
    expect(fallbackBlocked.statusCode).toBe(401);

    // Unconfigured role falls back to loginPasswordHash
    const mgrFallback = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      payload: { email: 'meera.deshmukh@educrm.local', password: 'FallbackPass!26' },
    });
    expect(mgrFallback.statusCode).toBe(200);
    expect(mgrFallback.json()).toMatchObject({ role: 'manager' });

    await app.close();
  });
});
