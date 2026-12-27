import type { FastifyPluginAsync } from 'fastify';
import { runCatchUpJobs } from '../../jobs/catchUpScheduler.js';
import { requireAuth } from '../../plugins/authContext.js';
import { assertRoleAllowed } from '../auth/rbac.js';
import type { createWaCoalescer } from '../messaging/waCoalescer.js';

export interface JobsRoutesOptions {
  coalescer: ReturnType<typeof createWaCoalescer>;
}

export const jobsRoutes: FastifyPluginAsync<JobsRoutesOptions> = async (fastify, options) => {
  fastify.post('/api/v1/admin/jobs/run', async (request) => {
    const auth = requireAuth(request);
    assertRoleAllowed(auth.role, ['manager', 'dpo']);
    return request.withTenantTx((client) =>
      runCatchUpJobs(client, { tenantId: auth.tenantId, coalescer: options.coalescer }),
    );
  });
};
