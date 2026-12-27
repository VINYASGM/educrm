import type { FastifyPluginAsync } from 'fastify';
import { ProblemError } from '../../lib/errors.js';

export interface HealthRoutesOptions {
  checkDatabase: () => Promise<void>;
}

export const healthRoutes: FastifyPluginAsync<HealthRoutesOptions> = async (fastify, options) => {
  fastify.get('/health/live', { config: { rateLimit: false } }, async (_request, reply) => {
    reply.header('cache-control', 'no-store');
    return { status: 'ok' };
  });

  fastify.get('/health/ready', { config: { rateLimit: false } }, async (request, reply) => {
    reply.header('cache-control', 'no-store');
    try {
      await options.checkDatabase();
    } catch {
      throw new ProblemError(503, 'service-unavailable', 'Database connectivity check failed.', {
        instance: request.url,
      });
    }
    return { status: 'ok' };
  });
};
