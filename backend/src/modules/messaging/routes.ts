import type { FastifyPluginAsync } from 'fastify';
import type { AdapterRegistry } from '../../adapters/types.js';
import { requireAuth } from '../../plugins/authContext.js';
import { endCall, saveDisposition, startCall, undoDisposition } from './callService.js';
import { listLeadEvents, sendMessage } from './messagingService.js';
import {
  callEndBodySchema,
  leadTokenParamsSchema,
  saveDispositionBodySchema,
  sendMessageBodySchema,
  undoDispositionBodySchema,
} from './schemas.js';

export interface MessagingRoutesOptions {
  registry: AdapterRegistry;
}

export const messagingRoutes: FastifyPluginAsync<MessagingRoutesOptions> = async (fastify, options) => {
  fastify.get('/api/v1/leads/:token/events', async (request) => {
    const auth = requireAuth(request);
    const { token } = leadTokenParamsSchema.parse(request.params);
    return request.withTenantTx((client) => listLeadEvents(client, auth, token));
  });

  fastify.post('/api/v1/leads/:token/messages', async (request, reply) => {
    const auth = requireAuth(request);
    const { token } = leadTokenParamsSchema.parse(request.params);
    const body = sendMessageBodySchema.parse(request.body);
    const outcome = await request.withIdempotentTx(
      { scope: `messages:${token}`, payload: body },
      async (client) => {
        const result = await sendMessage(client, auth, options.registry, {
          token,
          channel: body.channel,
          body: body.body,
          templateName: body.templateName,
        });
        return { statusCode: 201, body: result };
      },
    );
    if (outcome.replayed) {
      reply.header('idempotency-replayed', 'true');
    }
    return reply.code(outcome.statusCode).send(outcome.body);
  });

  fastify.post('/api/v1/leads/:token/calls/start', async (request) => {
    const auth = requireAuth(request);
    const { token } = leadTokenParamsSchema.parse(request.params);
    return request.withTenantTx((client) => startCall(client, auth, token));
  });

  fastify.post('/api/v1/leads/:token/calls/end', async (request, reply) => {
    const auth = requireAuth(request);
    const { token } = leadTokenParamsSchema.parse(request.params);
    const body = callEndBodySchema.parse(request.body);
    const outcome = await request.withIdempotentTx(
      { scope: `calls-end:${token}`, payload: body },
      async (client) => {
        const result = await endCall(client, auth, {
          token,
          durationSec: body.durationSec,
          summary: body.summary,
        });
        return { statusCode: 200, body: result };
      },
    );
    if (outcome.replayed) {
      reply.header('idempotency-replayed', 'true');
    }
    return reply.code(outcome.statusCode).send(outcome.body);
  });

  fastify.post('/api/v1/leads/:token/dispositions', async (request, reply) => {
    const auth = requireAuth(request);
    const { token } = leadTokenParamsSchema.parse(request.params);
    const body = saveDispositionBodySchema.parse(request.body);
    const outcome = await request.withIdempotentTx(
      { scope: `dispositions:${token}`, payload: body },
      async (client) => {
        const result = await saveDisposition(client, auth, {
          token,
          outcome: body.outcome,
          note: body.note,
        });
        return { statusCode: 201, body: result };
      },
    );
    if (outcome.replayed) {
      reply.header('idempotency-replayed', 'true');
    }
    return reply.code(outcome.statusCode).send(outcome.body);
  });

  fastify.delete('/api/v1/leads/:token/dispositions', async (request) => {
    const auth = requireAuth(request);
    const { token } = leadTokenParamsSchema.parse(request.params);
    const body = undoDispositionBodySchema.parse(request.body);
    return request.withTenantTx((client) =>
      undoDisposition(client, auth, { token, eventId: body.eventId, savedAt: new Date(body.savedAt) }),
    );
  });
};
