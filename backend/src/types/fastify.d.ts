import 'fastify';
import type { PoolClient } from 'pg';
import type { Env } from '../config/env.js';
import type { TenantContext } from '../db/neonClient.js';
import type { AuthContext } from '../plugins/authContext.js';

declare module 'fastify' {
  interface FastifyInstance {
    config: Env;
    withTenantTx: <T>(
      context: TenantContext,
      work: (client: PoolClient) => Promise<T>,
    ) => Promise<T>;
  }

  interface FastifyRequest {
    auth?: AuthContext;
    tenantContext?: TenantContext;
    csrfExpectedHash?: string;
    withTenantTx: <T>(work: (client: PoolClient) => Promise<T>) => Promise<T>;
  }
}
