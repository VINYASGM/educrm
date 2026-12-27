import type { FastifyInstance } from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildApp, type BuildAppOptions } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { validEnv } from './helpers/envFixture.js';

const ORIGIN = 'http://localhost:5173';
const env = loadEnv(validEnv({ NODE_ENV: 'test', CORS_ORIGIN: ORIGIN }));

function createApp(overrides: Partial<BuildAppOptions> = {}): Promise<FastifyInstance> {
  return buildApp({
    env,
    logger: false,
    checkDatabase: async () => undefined,
    ...overrides,
  });
}

describe('security headers and CORS', () => {
  it('sets hardened API headers on every response', async () => {
    const app = await createApp();
    try {
      const response = await app.inject({ method: 'GET', url: '/health/live' });
      expect(response.statusCode).toBe(200);
      expect(response.headers['x-content-type-options']).toBe('nosniff');
      expect(response.headers['x-frame-options']).toBe('DENY');
      expect(response.headers['referrer-policy']).toBe('no-referrer');
      expect(response.headers['strict-transport-security']).toContain('max-age=');
      expect(response.headers['x-powered-by']).toBeUndefined();
    } finally {
      await app.close();
    }
  });

  it('allows only the configured origin with credentials', async () => {
    const app = await createApp();
    try {
      const allowed = await app.inject({
        method: 'GET',
        url: '/health/live',
        headers: { origin: ORIGIN },
      });
      expect(allowed.headers['access-control-allow-origin']).toBe(ORIGIN);
      expect(allowed.headers['access-control-allow-credentials']).toBe('true');
      expect(allowed.headers['vary']).toContain('Origin');

      const rejected = await app.inject({
        method: 'GET',
        url: '/health/live',
        headers: { origin: 'https://evil.example' },
      });
      expect(rejected.headers['access-control-allow-origin']).toBeUndefined();

      const preflight = await app.inject({
        method: 'OPTIONS',
        url: '/health/live',
        headers: {
          origin: ORIGIN,
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type,x-csrf-token,idempotency-key',
        },
      });
      expect([200, 204]).toContain(preflight.statusCode);
      expect(preflight.headers['access-control-allow-origin']).toBe(ORIGIN);
      expect(preflight.headers['access-control-allow-credentials']).toBe('true');
      expect(String(preflight.headers['access-control-allow-methods'])).toContain('POST');
      const allowedHeaders = String(preflight.headers['access-control-allow-headers']).toLowerCase();
      expect(allowedHeaders).toContain('x-csrf-token');
      expect(allowedHeaders).toContain('idempotency-key');
      expect(allowedHeaders).toContain('content-type');
    } finally {
      await app.close();
    }
  });

  it('enforces a 1 MB body limit with an RFC 9457 413', async () => {
    const app = await createApp();
    app.post('/__test/echo', async (request) => request.body);
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/__test/echo',
        headers: { 'content-type': 'application/json' },
        payload: JSON.stringify({ blob: 'a'.repeat(1_048_576) }),
      });
      expect(response.statusCode).toBe(413);
      expect(response.headers['content-type']).toBe('application/problem+json; charset=utf-8');
      expect(response.json()).toEqual({
        type: '/problems/payload-too-large',
        title: 'Content Too Large',
        status: 413,
        detail: 'The request payload exceeds the allowed size limit.',
        instance: '/__test/echo',
      });
      expect(response.body.length).toBeLessThan(1_000);
    } finally {
      await app.close();
    }
  });

  it('rate-limits requests with an RFC 9457 429 and keeps health checks exempt', async () => {
    const app = await createApp();
    app.get(
      '/__test/limited',
      { config: { rateLimit: { max: 2, timeWindow: '1 minute' } } },
      async () => ({ ok: true }),
    );
    try {
      const health = await app.inject({ method: 'GET', url: '/health/live' });
      expect(health.statusCode).toBe(200);

      expect((await app.inject({ method: 'GET', url: '/__test/limited' })).statusCode).toBe(200);
      expect((await app.inject({ method: 'GET', url: '/__test/limited' })).statusCode).toBe(200);

      const limited = await app.inject({ method: 'GET', url: '/__test/limited' });
      expect(limited.statusCode).toBe(429);
      expect(limited.headers['content-type']).toBe('application/problem+json; charset=utf-8');
      expect(limited.headers['retry-after']).toBeDefined();
      expect(limited.json()).toEqual({
        type: '/problems/rate-limited',
        title: 'Too Many Requests',
        status: 429,
        detail: 'Too many requests. Please retry later.',
        instance: '/__test/limited',
      });

      expect((await app.inject({ method: 'GET', url: '/health/live' })).statusCode).toBe(200);
    } finally {
      await app.close();
    }
  });

  it('correlates requests via x-request-id without trusting arbitrary values', async () => {
    const app = await createApp();
    try {
      const provided = await app.inject({
        method: 'GET',
        url: '/health/live',
        headers: { 'x-request-id': 'trace-abc_123:456' },
      });
      expect(provided.headers['x-request-id']).toBe('trace-abc_123:456');

      const generated = await app.inject({
        method: 'GET',
        url: '/health/live',
        headers: { 'x-request-id': 'bad id with spaces <script>' },
      });
      expect(String(generated.headers['x-request-id'])).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      );
    } finally {
      await app.close();
    }
  });
});
