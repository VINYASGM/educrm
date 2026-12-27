import pg from 'pg';
import type { Pool as PgPool, PoolClient } from 'pg';
import { z } from 'zod';
import type { UserRole } from '../types/identity.js';

const { Pool } = pg;

export const READY_CHECK_TIMEOUT_MS = 2_000;

export interface TenantContext {
  tenantId: string;
  userId?: string;
  role?: UserRole;
}

type TenantTxPool = Pick<PgPool, 'connect'>;

const tenantContextSchema = z.object({
  tenantId: z.string().uuid(),
  userId: z.string().uuid().optional(),
  role: z.enum(['counsellor', 'team_lead', 'manager', 'dpo']).optional(),
});

export function createPool(connectionString: string): PgPool {
  return new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 15_000,
  });
}

export async function pingDatabase(pool: PgPool, timeoutMs: number = READY_CHECK_TIMEOUT_MS): Promise<void> {
  const query = pool.query('SELECT 1');
  query.catch(() => undefined);

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error('Database readiness check timed out'));
    }, timeoutMs);
    timer.unref?.();
  });

  try {
    await Promise.race([query, timeout]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function parseTenantContext(context: TenantContext): z.infer<typeof tenantContextSchema> {
  const parsed = tenantContextSchema.safeParse(context);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue?.path.join('.') ?? 'context';
    throw new Error(`Invalid tenant transaction context: ${path} ${issue?.message ?? 'is invalid'}`);
  }
  return parsed.data;
}

export async function withTenantTx<T>(
  pool: TenantTxPool,
  context: TenantContext,
  work: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const parsed = parseTenantContext(context);
  const client = await pool.connect();
  let begun = false;
  let released = false;

  try {
    await client.query('BEGIN');
    begun = true;
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [parsed.tenantId]);
    if (parsed.userId !== undefined) {
      await client.query("SELECT set_config('app.user_id', $1, true)", [parsed.userId]);
    }
    if (parsed.role !== undefined) {
      await client.query("SELECT set_config('app.role', $1, true)", [parsed.role]);
    }

    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    let releaseError: Error | undefined;
    if (begun) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        releaseError = rollbackError instanceof Error ? rollbackError : new Error('ROLLBACK failed');
      }
    }
    if (releaseError !== undefined) {
      client.release(releaseError);
      released = true;
    }
    throw error;
  } finally {
    if (!released) {
      client.release();
    }
  }
}
