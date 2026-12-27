import Fastify from 'fastify';
import type { Pool as PgPool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { rlsContextPlugin } from '../src/plugins/rlsContext.js';
import { errorHandlerPlugin } from '../src/plugins/errorHandler.js';
import type { TenantContext } from '../src/db/neonClient.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function createMockPool() {
  const query = vi.fn(async () => ({ rows: [{ ok: true }] }));
  const release = vi.fn();
  const client = { query, release } as unknown as PoolClient;
  const connect = vi.fn(async () => client);
  const pool = { connect } as unknown as PgPool;
  return { pool, client, query, release, connect };
}

describe('rlsContextPlugin', () => {
  it('binds app.tenant_id, app.user_id, and app.role locally via fastify.withTenantTx', async () => {
    const { pool, query, release } = createMockPool();
    const app = Fastify({ logger: false });
    await app.register(rlsContextPlugin, { pool });

    const context: TenantContext = {
      tenantId: TENANT_ID,
      userId: USER_ID,
      role: 'counsellor',
    };
    const result = await app.withTenantTx(context, async (client) => {
      await client.query('SELECT 1');
      return 'scoped';
    });

    expect(result).toBe('scoped');
    expect(query.mock.calls).toEqual([
      ['BEGIN'],
      ["SELECT set_config('app.tenant_id', $1, true)", [TENANT_ID]],
      ["SELECT set_config('app.user_id', $1, true)", [USER_ID]],
      ["SELECT set_config('app.role', $1, true)", ['counsellor']],
      ['SELECT 1'],
      ['COMMIT'],
    ]);
    expect(release).toHaveBeenCalledTimes(1);
    await app.close();
  });

  it('executes request.withTenantTx using request.tenantContext inside a single transaction', async () => {
    const { pool, query } = createMockPool();
    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    await app.register(rlsContextPlugin, { pool });

    app.addHook('onRequest', async (request) => {
      request.tenantContext = {
        tenantId: TENANT_ID,
        userId: USER_ID,
        role: 'team_lead',
      };
    });

    app.get('/scoped', async (request) => {
      return request.withTenantTx(async (client) => {
        await client.query('SELECT current_setting($1, true)', ['app.tenant_id']);
        return { scoped: true };
      });
    });

    const response = await app.inject({ method: 'GET', url: '/scoped' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ scoped: true });
    expect(query.mock.calls).toEqual([
      ['BEGIN'],
      ["SELECT set_config('app.tenant_id', $1, true)", [TENANT_ID]],
      ["SELECT set_config('app.user_id', $1, true)", [USER_ID]],
      ["SELECT set_config('app.role', $1, true)", ['team_lead']],
      ['SELECT current_setting($1, true)', ['app.tenant_id']],
      ['COMMIT'],
    ]);
    await app.close();
  });

  it('fails closed with 500 problem+json when request.tenantContext is missing', async () => {
    const { pool, connect } = createMockPool();
    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    await app.register(rlsContextPlugin, { pool });

    app.get('/unscoped', async (request) => {
      return request.withTenantTx(async () => ({ leaked: true }));
    });

    const response = await app.inject({ method: 'GET', url: '/unscoped' });
    expect(response.statusCode).toBe(500);
    expect(response.headers['content-type']).toContain('application/problem+json');
    expect(response.json()).toMatchObject({
      type: '/problems/missing-tenant-context',
      status: 500,
    });
    expect(connect).not.toHaveBeenCalled();
    await app.close();
  });

  it('rejects invalid tenantContext UUID without connecting to the pool', async () => {
    const { pool, connect } = createMockPool();
    const app = Fastify({ logger: false });
    await app.register(rlsContextPlugin, { pool });

    await expect(
      app.withTenantTx({ tenantId: 'not-a-uuid' }, async () => 'nope'),
    ).rejects.toThrow(/tenantId/i);
    expect(connect).not.toHaveBeenCalled();
    await app.close();
  });
});
