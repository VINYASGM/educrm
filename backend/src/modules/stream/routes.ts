import type { FastifyPluginAsync } from 'fastify';
import { requireAuth } from '../../plugins/authContext.js';
import type { TenantEventBus } from './eventBus.js';

export interface StreamRoutesOptions {
  eventBus: TenantEventBus;
  heartbeatMs?: number;
}

export const streamRoutes: FastifyPluginAsync<StreamRoutesOptions> = async (fastify, options) => {
  const heartbeatMs = options.heartbeatMs ?? 25_000;

  fastify.get('/api/v1/stream', async (request, reply) => {
    const auth = requireAuth(request);
    reply.hijack();
    reply.raw.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      connection: 'keep-alive',
      'x-accel-buffering': 'no',
    });

    reply.raw.write(': connected\n\n');

    const unsubscribe = options.eventBus.subscribe(
      { tenantId: auth.tenantId, userId: auth.userId, role: auth.role },
      (event) => {
        reply.raw.write(`event: ${event.type}\ndata: ${JSON.stringify(event.data)}\n\n`);
      },
    );

    const heartbeat = setInterval(() => {
      reply.raw.write(': heartbeat\n\n');
    }, heartbeatMs);
    heartbeat.unref?.();

    request.raw.on('close', () => {
      clearInterval(heartbeat);
      unsubscribe();
    });
  });
};
