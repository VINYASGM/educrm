import type { FastifyInstance } from 'fastify';
import { describe, expect, it, vi } from 'vitest';
import { buildApp, type BuildAppOptions } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { ProblemError } from '../src/lib/errors.js';
import { validEnv } from './helpers/envFixture.js';

const env = loadEnv(validEnv({ NODE_ENV: 'test' }));

function createApp(overrides: Partial<BuildAppOptions> = {}): Promise<FastifyInstance> {
  return buildApp({
    env,
    logger: false,
    checkDatabase: async () => undefined,
    ...overrides,
  });
}

describe('Fastify app shell', () => {
  it('decorates the instance with the validated config', async () => {
    const app = await createApp();
    try {
      expect(app.config).toBe(env);
    } finally {
      await app.close();
    }
  });

  it('GET /health/live returns 200 { status: "ok" } without touching the database', async () => {
    const checkDatabase = vi.fn(async () => undefined);
    const app = await createApp({ checkDatabase });
    try {
      const response = await app.inject({ method: 'GET', url: '/health/live' });
      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toMatch(/^application\/json/);
      expect(response.json()).toEqual({ status: 'ok' });
      expect(checkDatabase).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it('GET /health/ready returns 200 when the database probe succeeds', async () => {
    const checkDatabase = vi.fn(async () => undefined);
    const app = await createApp({ checkDatabase });
    try {
      const response = await app.inject({ method: 'GET', url: '/health/ready' });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ status: 'ok' });
      expect(checkDatabase).toHaveBeenCalledTimes(1);
    } finally {
      await app.close();
    }
  });

  it('GET /health/ready returns a safe 503 problem when the database probe fails', async () => {
    const checkDatabase = vi.fn(async () => {
      throw new Error('connect ECONNREFUSED 10.0.0.5:5432 select * from pii_vault');
    });
    const app = await createApp({ checkDatabase });
    try {
      const response = await app.inject({ method: 'GET', url: '/health/ready' });
      expect(response.statusCode).toBe(503);
      expect(response.headers['content-type']).toBe('application/problem+json; charset=utf-8');
      expect(response.json()).toEqual({
        type: '/problems/service-unavailable',
        title: 'Service Unavailable',
        status: 503,
        detail: 'Database connectivity check failed.',
        instance: '/health/ready',
      });
      expect(response.body).not.toContain('ECONNREFUSED');
      expect(response.body).not.toContain('pii_vault');
    } finally {
      await app.close();
    }
  });

  it('unknown routes return an RFC 9457 404', async () => {
    const app = await createApp();
    try {
      const response = await app.inject({ method: 'GET', url: '/api/v1/does-not-exist?x=1' });
      expect(response.statusCode).toBe(404);
      expect(response.headers['content-type']).toBe('application/problem+json; charset=utf-8');
      expect(response.json()).toEqual({
        type: '/problems/not-found',
        title: 'Not Found',
        status: 404,
        detail: 'The requested resource could not be found.',
        instance: '/api/v1/does-not-exist?x=1',
      });
    } finally {
      await app.close();
    }
  });

  it('maps domain ProblemError instances and hides unexpected failures', async () => {
    const app = await createApp();
    app.get('/__test/problem', async () => {
      throw new ProblemError(409, 'opted-out', 'Recipient has opted out.');
    });
    app.get('/__test/boom', async () => {
      throw new Error('select * from pii_vault where token = $1 -- secret SQL');
    });
    try {
      const problem = await app.inject({ method: 'GET', url: '/__test/problem' });
      expect(problem.statusCode).toBe(409);
      expect(problem.headers['content-type']).toBe('application/problem+json; charset=utf-8');
      expect(problem.json()).toMatchObject({
        type: '/problems/opted-out',
        status: 409,
        detail: 'Recipient has opted out.',
        instance: '/__test/problem',
      });

      const boom = await app.inject({ method: 'GET', url: '/__test/boom' });
      expect(boom.statusCode).toBe(500);
      expect(boom.headers['content-type']).toBe('application/problem+json; charset=utf-8');
      expect(boom.json()).toEqual({
        type: '/problems/internal-error',
        title: 'Internal Server Error',
        status: 500,
        detail: 'An unexpected error occurred.',
        instance: '/__test/boom',
      });
      expect(boom.body).not.toContain('pii_vault');
      expect(boom.body).not.toContain('stack');
    } finally {
      await app.close();
    }
  });

  it('maps malformed JSON bodies to a safe 400 problem without echoing the payload', async () => {
    const app = await createApp();
    app.post('/__test/echo', async (request) => request.body);
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/__test/echo',
        headers: { 'content-type': 'application/json' },
        payload: '{"phone":"9876544821",',
      });
      expect(response.statusCode).toBe(400);
      expect(response.headers['content-type']).toBe('application/problem+json; charset=utf-8');
      expect(response.json()).toEqual({
        type: '/problems/bad-request',
        title: 'Bad Request',
        status: 400,
        detail: 'The request is malformed or contains invalid parameters.',
        instance: '/__test/echo',
      });
      expect(response.body).not.toContain('9876544821');
      expect(response.body).not.toContain('Unexpected');
    } finally {
      await app.close();
    }
  });
});
