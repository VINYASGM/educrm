import type { FastifyPluginAsync } from 'fastify';
import { requireAuth } from '../../plugins/authContext.js';
import { listDltTemplates, listWhatsappTemplates } from './templateService.js';

export const templateRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/v1/templates/whatsapp', async (request) => {
    const auth = requireAuth(request);
    const items = await request.withTenantTx((client) =>
      listWhatsappTemplates(client, auth.tenantId),
    );
    return { items };
  });

  fastify.get('/api/v1/templates/dlt', async (request) => {
    const auth = requireAuth(request);
    const items = await request.withTenantTx((client) => listDltTemplates(client, auth.tenantId));
    return { items };
  });
};
