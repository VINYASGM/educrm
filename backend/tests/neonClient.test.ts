import type { Pool as PgPool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import {
  createPool,
  pingDatabase,
  READY_CHECK_TIMEOUT_MS,
  withTenantTx,
} from '../src/db/neonClient.js';

const TENANT_ID = '00000000-0000-4000-8000-000000000001';
const USER_ID = '00000000-0000-4000-8000-000000000101';

function mockPool(
  handler: (sql: string, params?: unknown[]) => Promise<unknown> = async () => ({ rows: [] }),
) {
  const query = vi.fn(async (sql: string, params?: unknown[]) => handler(sql, params));
  const release = vi.fn();
  const client = { query, release } as unknown as PoolClient;
  const connect = vi.fn(async () => client);
  const pool = { connect } as unknown as PgPool;
  return { pool, client, query, release, connect };
}

describe('Neon-ready pg pool helper', () => {
  it('creates a pool tuned for Neon free tier', async () => {
    const pool = createPool('postgresql://educrm:educrm@127.0.0.1:5432/educrm');
    try {
      const options = pool.options as { max?: number; connectionTimeoutMillis?: number };
      expect(options.max).toBe(5);
      expect(options.connectionTimeoutMillis).toBe(15_000);
    } finally {
      await pool.end();
    }
  });

  it('resolves when SELECT 1 succeeds', async () => {
    const query = vi.fn(async () => ({ rows: [{ '?column?': 1 }] }));
    const pool = { query } as unknown as PgPool;
    await expect(pingDatabase(pool, 50)).resolves.toBeUndefined();
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('propagates database errors', async () => {
    const pool = {
      query: vi.fn(async () => {
        throw new Error('database unavailable');
      }),
    } as unknown as PgPool;
    await expect(pingDatabase(pool, 50)).rejects.toThrow('database unavailable');
  });

  it('bounds slow connection attempts with a timeout', async () => {
    const hangingPool = {
      query: vi.fn(() => new Promise(() => undefined)),
    } as unknown as PgPool;
    const startedAt = Date.now();
    await expect(pingDatabase(hangingPool, 25)).rejects.toThrow(/timed out/);
    expect(Date.now() - startedAt).toBeLessThan(500);
    expect(READY_CHECK_TIMEOUT_MS).toBe(2_000);
  });

  it('does not produce unhandled rejections when the query fails after the timeout', async () => {
    const lateReject = new Promise((_resolve, reject) => {
      setTimeout(() => reject(new Error('late query failure')), 30);
    });
    const pool = { query: vi.fn(() => lateReject) } as unknown as PgPool;
    await expect(pingDatabase(pool, 10)).rejects.toThrow(/timed out/);
    await new Promise((resolve) => setTimeout(resolve, 60));
  });
});

describe('withTenantTx', () => {
  it('binds tenant, user, and role locally inside a committed transaction', async () => {
    const { pool, client, query, release, connect } = mockPool();
    const work = vi.fn(async (tx: PoolClient) => {
      expect(tx).toBe(client);
      return 'done';
    });

    await expect(
      withTenantTx(pool, { tenantId: TENANT_ID, userId: USER_ID, role: 'counsellor' }, work),
    ).resolves.toBe('done');

    expect(connect).toHaveBeenCalledTimes(1);
    expect(work).toHaveBeenCalledWith(client);
    expect(query.mock.calls).toEqual([
      ['BEGIN'],
      ["SELECT set_config('app.tenant_id', $1, true)", [TENANT_ID]],
      ["SELECT set_config('app.user_id', $1, true)", [USER_ID]],
      ["SELECT set_config('app.role', $1, true)", ['counsellor']],
      ['COMMIT'],
    ]);
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith();
  });

  it('binds only the tenant when user and role are omitted', async () => {
    const { pool, query } = mockPool();

    await withTenantTx(pool, { tenantId: TENANT_ID }, async () => undefined);

    expect(query.mock.calls).toEqual([
      ['BEGIN'],
      ["SELECT set_config('app.tenant_id', $1, true)", [TENANT_ID]],
      ['COMMIT'],
    ]);
  });

  it('rolls back and releases the client when the transaction callback throws', async () => {
    const { pool, query, release } = mockPool();
    const failure = new Error('handler failed');

    await expect(
      withTenantTx(pool, { tenantId: TENANT_ID }, async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);

    expect(query.mock.calls).toEqual([
      ['BEGIN'],
      ["SELECT set_config('app.tenant_id', $1, true)", [TENANT_ID]],
      ['ROLLBACK'],
    ]);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid tenant context before checking out a connection', async () => {
    const { pool, connect } = mockPool();

    await expect(
      withTenantTx(pool, { tenantId: 'not-a-uuid' }, async () => undefined),
    ).rejects.toThrow(/tenantId/);
    expect(connect).not.toHaveBeenCalled();
  });

  it('rejects an invalid user id before checking out a connection', async () => {
    const { pool, connect } = mockPool();

    await expect(
      withTenantTx(pool, { tenantId: TENANT_ID, userId: 'not-a-uuid' }, async () => undefined),
    ).rejects.toThrow(/userId/);
    expect(connect).not.toHaveBeenCalled();
  });

  it('releases the client without rolling back when BEGIN fails', async () => {
    const { pool, query, release } = mockPool(async (sql) => {
      if (sql === 'BEGIN') {
        throw new Error('begin failed');
      }
      return { rows: [] };
    });

    await expect(
      withTenantTx(pool, { tenantId: TENANT_ID }, async () => undefined),
    ).rejects.toThrow('begin failed');

    expect(query.mock.calls).toEqual([['BEGIN']]);
    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith();
  });

  it('preserves the callback error and destroys the client when ROLLBACK fails', async () => {
    const rollbackFailure = new Error('rollback connection lost');
    const { pool, release } = mockPool(async (sql) => {
      if (sql === 'ROLLBACK') {
        throw rollbackFailure;
      }
      return { rows: [] };
    });
    const callbackFailure = new Error('handler failed');

    await expect(
      withTenantTx(pool, { tenantId: TENANT_ID }, async () => {
        throw callbackFailure;
      }),
    ).rejects.toBe(callbackFailure);

    expect(release).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledWith(rollbackFailure);
  });
});
