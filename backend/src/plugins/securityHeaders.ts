import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import fp from 'fastify-plugin';
import type { Env } from '../config/env.js';
import { ProblemError } from '../lib/errors.js';

export interface SecurityHeadersOptions {
  env: Env;
}

const RATE_LIMIT_MAX = 300;
const RATE_LIMIT_WINDOW = '1 minute';

export const securityHeadersPlugin = fp(
  async (fastify, options: SecurityHeadersOptions) => {
    await fastify.register(helmet, {
      xFrameOptions: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
    });

    await fastify.register(cors, {
      origin: (origin, callback) => {
        callback(null, origin === undefined || origin === options.env.corsOrigin);
      },
      credentials: true,
      methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'Idempotency-Key'],
      exposedHeaders: ['Retry-After', 'X-Request-Id'],
      maxAge: 600,
    });

    await fastify.register(rateLimit, {
      global: true,
      max: RATE_LIMIT_MAX,
      timeWindow: RATE_LIMIT_WINDOW,
      errorResponseBuilder: (request) =>
        new ProblemError(429, 'rate-limited', 'Too many requests. Please retry later.', {
          instance: request.url,
        }),
    });

    fastify.addHook('onSend', async (request, reply, payload) => {
      reply.header('x-request-id', request.id);
      const existingVary = reply.getHeader('vary');
      const vary = existingVary === undefined ? '' : String(existingVary);
      const tokens = vary
        .split(',')
        .map((token) => token.trim().toLowerCase())
        .filter(Boolean);
      if (!tokens.includes('origin')) {
        reply.header('vary', tokens.length > 0 ? `${vary}, Origin` : 'Origin');
      }
      return payload;
    });
  },
  { name: 'security-headers' },
);
