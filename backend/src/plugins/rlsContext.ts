import fp from 'fastify-plugin';
import type { FastifyRequest } from 'fastify';
import type { Pool as PgPool, PoolClient } from 'pg';
import { withTenantTx, type TenantContext } from '../db/neonClient.js';
import { ProblemError } from '../lib/errors.js';
import {
  executeIdempotent,
  type IdempotentHandlerResponse,
  type IdempotentResult,
} from '../lib/idempotency.js';

export type TenantTxPool = Pick<PgPool, 'connect'>;

export interface RlsContextPluginOptions {
  pool: TenantTxPool;
}

export const rlsContextPlugin = fp(
  async (fastify, options: RlsContextPluginOptions) => {
    const runScoped = <T>(
      context: TenantContext,
      work: (client: PoolClient) => Promise<T>,
    ): Promise<T> => withTenantTx(options.pool, context, work);

    fastify.decorate('withTenantTx', runScoped);
    fastify.decorateRequest('tenantContext', undefined);
    fastify.decorateRequest('withTenantTx', async function <T>(
      this: { tenantContext?: TenantContext },
      work: (client: PoolClient) => Promise<T>,
    ): Promise<T> {
      if (this.tenantContext === undefined) {
        throw new ProblemError(
          500,
          'missing-tenant-context',
          'Tenant database context is not set for this request.',
        );
      }
      return runScoped(this.tenantContext, work);
    });
    fastify.decorateRequest('withIdempotentTx', async function <T>(
      this: FastifyRequest,
      opts: { scope: string; payload: unknown },
      handler: (client: PoolClient) => Promise<IdempotentHandlerResponse<T>>,
    ): Promise<IdempotentResult<T>> {
      if (this.tenantContext === undefined) {
        throw new ProblemError(
          500,
          'missing-tenant-context',
          'Tenant database context is not set for this request.',
        );
      }
      const rawKey = this.headers['idempotency-key'];
      const key = (Array.isArray(rawKey) ? rawKey[0] : rawKey)?.trim();
      if (!key) {
        const res = await runScoped(this.tenantContext, handler);
        return { ...res, replayed: false };
      }
      return executeIdempotent(
        options.pool,
        this.tenantContext,
        { scope: opts.scope, key, request: opts.payload },
        handler,
      );
    });
  },
  { name: 'rls-context' },
);
