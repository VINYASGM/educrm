import type { FastifyPluginAsync } from 'fastify';
import { ProblemError } from '../../lib/errors.js';
import { verifyWebhookSignature } from '../leads/webhookRoutes.js';

export interface MessagingWebhookRoutesOptions {
  webhookSecret: string;
}

export const messagingWebhookRoutes: FastifyPluginAsync<MessagingWebhookRoutesOptions> = async (
  fastify,
  options,
) => {
  fastify.post('/api/v1/webhooks/channels/:provider', async (request, reply) => {
    const rawBody = JSON.stringify(request.body ?? {});
    const sigHeader = request.headers['x-webhook-signature'];
    const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;

    if (!verifyWebhookSignature(rawBody, signature, options.webhookSecret)) {
      throw new ProblemError(401, 'invalid-webhook-signature', 'Webhook signature verification failed.');
    }

    return reply.code(202).send({ accepted: true });
  });
};
