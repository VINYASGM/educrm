import type { FastifyPluginAsync } from 'fastify';
import type { EncryptionKeyring, KeyMaterial } from '../../lib/crypto.js';
import { requireAuth } from '../../plugins/authContext.js';
import {
  addAlternateContactBlind,
  denyLeadExport,
  getLeadByToken,
  listLeads,
  reassignLead,
  updateLeadStage,
} from './leadService.js';
import {
  addAlternateContactSchema,
  leadListQuerySchema,
  leadTokenParamsSchema,
  reassignLeadSchema,
  updateLeadStageSchema,
} from './schemas.js';

export interface LeadRoutesOptions {
  keyring: EncryptionKeyring;
  hmacKey: KeyMaterial;
}

export const leadRoutes: FastifyPluginAsync<LeadRoutesOptions> = async (fastify, options) => {
  fastify.get('/api/v1/leads/export', async (request) => {
    const auth = requireAuth(request);
    return request.withTenantTx((client) => denyLeadExport(client, auth));
  });

  fastify.post('/api/v1/leads/export', async (request) => {
    const auth = requireAuth(request);
    return request.withTenantTx((client) => denyLeadExport(client, auth));
  });

  fastify.get('/api/v1/leads', async (request) => {
    const auth = requireAuth(request);
    const query = leadListQuerySchema.parse(request.query);
    return request.withTenantTx((client) => listLeads(client, auth, query));
  });

  fastify.get('/api/v1/leads/:token', async (request) => {
    const auth = requireAuth(request);
    const { token } = leadTokenParamsSchema.parse(request.params);
    return request.withTenantTx((client) => getLeadByToken(client, auth, token));
  });

  fastify.patch('/api/v1/leads/:token/stage', async (request) => {
    const auth = requireAuth(request);
    const { token } = leadTokenParamsSchema.parse(request.params);
    const body = updateLeadStageSchema.parse(request.body);
    return request.withTenantTx((client) =>
      updateLeadStage(client, auth, { token, stage: body.stage, expectedVersion: body.version }),
    );
  });

  fastify.post('/api/v1/leads/:token/alternate-contacts', async (request, reply) => {
    const auth = requireAuth(request);
    const { token } = leadTokenParamsSchema.parse(request.params);
    const body = addAlternateContactSchema.parse(request.body);
    const outcome = await request.withIdempotentTx(
      { scope: `alt-contact:${token}`, payload: body },
      async (client) => {
        const result = await addAlternateContactBlind(client, auth, {
          token,
          rawPhone: body.phone,
          keyring: options.keyring,
          hmacKey: options.hmacKey,
        });
        return { statusCode: 200, body: result };
      },
    );
    if (outcome.replayed) {
      reply.header('idempotency-replayed', 'true');
    }
    return reply.code(outcome.statusCode).send(outcome.body);
  });

  fastify.post('/api/v1/leads/:token/reassign', async (request) => {
    const auth = requireAuth(request);
    const { token } = leadTokenParamsSchema.parse(request.params);
    const body = reassignLeadSchema.parse(request.body);
    return request.withTenantTx((client) =>
      reassignLead(client, auth, { token, newOwnerId: body.newOwnerId }),
    );
  });
};
