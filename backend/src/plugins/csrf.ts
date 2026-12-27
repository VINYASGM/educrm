import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import fp from 'fastify-plugin';
import { ProblemError } from '../lib/errors.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const HEX_64_PATTERN = /^[0-9a-f]{64}$/;

export function generateCsrfToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashSecretToken(raw: string): string {
  return createHash('sha256').update(raw, 'utf8').digest('hex');
}

export function verifyCsrfHash(providedToken: string | undefined, expectedHash: string): boolean {
  if (typeof providedToken !== 'string' || providedToken.length === 0) {
    return false;
  }
  if (!HEX_64_PATTERN.test(expectedHash)) {
    return false;
  }
  const actualBuf = Buffer.from(hashSecretToken(providedToken), 'hex');
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
}

export const csrfPlugin = fp(
  async (fastify) => {
    fastify.decorateRequest('csrfExpectedHash', undefined);

    fastify.addHook('preValidation', async (request) => {
      if (!MUTATING_METHODS.has(request.method)) {
        return;
      }
      if (request.csrfExpectedHash === undefined) {
        return;
      }
      const header = request.headers['x-csrf-token'];
      const token = Array.isArray(header) ? header[0] : header;
      if (!verifyCsrfHash(token, request.csrfExpectedHash)) {
        throw new ProblemError(
          403,
          'csrf-invalid',
          'Missing or invalid CSRF token.',
          { instance: request.url },
        );
      }
    });
  },
  { name: 'csrf' },
);
