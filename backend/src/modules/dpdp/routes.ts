import type { FastifyPluginAsync } from 'fastify';
import { requireAuth } from '../../plugins/authContext.js';
import { initiateRule8Erasure, listDpdpLedger, optOutLeadCrossChannel } from './dpdpService.js';
import { dpdpTokenParamsSchema } from './schemas.js';

export const dpdpRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post('/api/v1/leads/:token/consent/opt-out', async (request) => {
    const auth = requireAuth(request);
    const { token } = dpdpTokenParamsSchema.parse(request.params);
    return request.withTenantTx((client) => optOutLeadCrossChannel(client, auth, token));
  });

  fastify.get('/api/v1/security/dpdp', async (request) => {
    const auth = requireAuth(request);
    const items = await request.withTenantTx((client) => listDpdpLedger(client, auth));
    return { items };
  });

  fastify.post('/api/v1/security/dpdp/requests/:token/erasure', async (request) => {
    const auth = requireAuth(request);
    const { token } = dpdpTokenParamsSchema.parse(request.params);
    return request.withTenantTx((client) => initiateRule8Erasure(client, auth, { token }));
  });
};
