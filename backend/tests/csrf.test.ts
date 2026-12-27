import Fastify from 'fastify';
import { describe, expect, it } from 'vitest';
import { errorHandlerPlugin } from '../src/plugins/errorHandler.js';
import {
  csrfPlugin,
  generateCsrfToken,
  hashSecretToken,
  verifyCsrfHash,
} from '../src/plugins/csrf.js';

describe('csrfPlugin', () => {
  it('generates high-entropy tokens and compares hashes in constant time', () => {
    const token = generateCsrfToken();
    expect(token.length).toBeGreaterThanOrEqual(40);
    const hash = hashSecretToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyCsrfHash(token, hash)).toBe(true);
    expect(verifyCsrfHash(`${token}x`, hash)).toBe(false);
    expect(verifyCsrfHash(undefined, hash)).toBe(false);
    expect(verifyCsrfHash(token, 'not-a-hash')).toBe(false);
  });

  it('allows safe methods and matching X-CSRF-Token on cookie-authenticated mutations', async () => {
    const csrfToken = generateCsrfToken();
    const expectedHash = hashSecretToken(csrfToken);
    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    app.addHook('onRequest', async (request) => {
      if (request.headers.cookie?.includes('educrm_session=')) {
        request.csrfExpectedHash = expectedHash;
      }
    });
    await app.register(csrfPlugin);
    app.get('/read', async () => ({ ok: true }));
    app.post('/mutate', async () => ({ ok: true }));

    const getRes = await app.inject({
      method: 'GET',
      url: '/read',
      headers: { cookie: 'educrm_session=abc' },
    });
    expect(getRes.statusCode).toBe(200);

    const okPost = await app.inject({
      method: 'POST',
      url: '/mutate',
      headers: {
        cookie: 'educrm_session=abc',
        'x-csrf-token': csrfToken,
      },
    });
    expect(okPost.statusCode).toBe(200);
    await app.close();
  });

  it('rejects cookie-authenticated mutations with missing or wrong X-CSRF-Token', async () => {
    const expectedHash = hashSecretToken(generateCsrfToken());
    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    app.addHook('onRequest', async (request) => {
      if (request.headers.cookie?.includes('educrm_session=')) {
        request.csrfExpectedHash = expectedHash;
      }
    });
    await app.register(csrfPlugin);
    app.post('/mutate', async () => ({ ok: true }));

    const missing = await app.inject({
      method: 'POST',
      url: '/mutate',
      headers: { cookie: 'educrm_session=abc' },
    });
    expect(missing.statusCode).toBe(403);
    expect(missing.headers['content-type']).toContain('application/problem+json');
    expect(missing.json()).toMatchObject({ type: '/problems/csrf-invalid', status: 403 });

    const wrong = await app.inject({
      method: 'POST',
      url: '/mutate',
      headers: {
        cookie: 'educrm_session=abc',
        'x-csrf-token': 'wrong-token',
      },
    });
    expect(wrong.statusCode).toBe(403);
    expect(wrong.json()).toMatchObject({ type: '/problems/csrf-invalid', status: 403 });
    await app.close();
  });

  it('exempts pre-auth WebAuthn login, bootstrap, and public walk-in POSTs when a session cookie is present', async () => {
    const expectedHash = hashSecretToken(generateCsrfToken());
    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    app.addHook('onRequest', async (request) => {
      if (request.headers.cookie?.includes('educrm_session=')) {
        request.csrfExpectedHash = expectedHash;
      }
    });
    await app.register(csrfPlugin);
    app.post('/api/v1/auth/webauthn/login/options', async () => ({ ok: true }));
    app.post('/api/v1/auth/webauthn/login/verify', async () => ({ ok: true }));
    app.post('/api/v1/auth/webauthn/bootstrap/options', async () => ({ ok: true }));
    app.post('/api/v1/auth/webauthn/bootstrap/verify', async () => ({ ok: true }));
    app.post('/api/v1/walk-in', async () => ({ ok: true }));
    app.post('/api/v1/walk-in/batch', async () => ({ ok: true }));
    app.post('/api/v1/auth/webauthn/register/options', async () => ({ ok: true }));

    for (const url of [
      '/api/v1/auth/webauthn/login/options',
      '/api/v1/auth/webauthn/login/verify',
      '/api/v1/auth/webauthn/bootstrap/options',
      '/api/v1/auth/webauthn/bootstrap/verify',
      '/api/v1/walk-in',
      '/api/v1/walk-in/batch',
    ]) {
      const res = await app.inject({
        method: 'POST',
        url,
        headers: { cookie: 'educrm_session=abc' },
      });
      expect(res.statusCode).toBe(200);
    }

    const reg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/webauthn/register/options',
      headers: { cookie: 'educrm_session=abc' },
    });
    expect(reg.statusCode).toBe(403);
    await app.close();
  });
});
