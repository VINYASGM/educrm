import type { FastifyPluginAsync } from 'fastify';
import { requireAuth } from '../../plugins/authContext.js';
import { assertRoleAllowed } from '../auth/rbac.js';
import { getCpaFunnel, getPodPulse, getStuckLeadRadar } from './analyticsService.js';
import { stuckRadarQuerySchema } from './schemas.js';

export const analyticsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/v1/analytics/pulse', async (request) => {
    const auth = requireAuth(request);
    assertRoleAllowed(auth.role, ['team_lead', 'manager', 'dpo']);
    const items = await request.withTenantTx((client) => getPodPulse(client, auth.tenantId));
    return { items };
  });

  fastify.get('/api/v1/analytics/cpa', async (request) => {
    const auth = requireAuth(request);
    assertRoleAllowed(auth.role, ['team_lead', 'manager', 'dpo']);
    const items = await request.withTenantTx((client) => getCpaFunnel(client, auth.tenantId));
    return { items };
  });

  fastify.get('/api/v1/analytics/stuck', async (request) => {
    const auth = requireAuth(request);
    assertRoleAllowed(auth.role, ['team_lead', 'manager', 'dpo']);
    const { minHours } = stuckRadarQuerySchema.parse(request.query);
    const items = await request.withTenantTx((client) =>
      getStuckLeadRadar(client, auth.tenantId, minHours),
    );
    return { items };
  });
};
