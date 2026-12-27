import { Writable } from 'node:stream';
import pino from 'pino';
import { describe, expect, it } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { buildLoggerOptions, SENSITIVE_LOG_KEYS } from '../src/lib/logger.js';
import { validEnv } from './helpers/envFixture.js';

function captureLogs(): { stream: Writable; output: () => string } {
  const chunks: string[] = [];
  const stream = new Writable({
    write(chunk, _encoding, callback) {
      chunks.push(String(chunk));
      callback();
    },
  });
  return { stream, output: () => chunks.join('') };
}

describe('logger configuration', () => {
  it('redacts cookies, auth headers, secrets, and PII fields', () => {
    const { stream, output } = captureLogs();
    const env = loadEnv(validEnv({ NODE_ENV: 'production' }));
    const logger = pino(buildLoggerOptions(env), stream);

    logger.info(
      {
        req: {
          headers: {
            cookie: 'sid=SECRET_COOKIE',
            authorization: 'Bearer SECRET_BEARER',
            'x-csrf-token': 'SECRET_CSRF',
            'x-api-key': 'SECRET_API_KEY',
          },
        },
        res: { headers: { 'set-cookie': 'sid=SECRET_SET_COOKIE' } },
        user: {
          phone: '9876544821',
          email: 'aarav.canary@gmail.com',
          aadhaar: '123456789092',
          pan: 'ABCDE1234F',
          sessionToken: 'SECRET_SESSION_TOKEN',
          ciphertext: 'SECRET_CIPHERTEXT',
        },
        phone: '+919876544821',
        rawEmail: 'top-level-canary@example.com',
        piiEncryptionKey: 'SECRET_PII_KEY',
        note: 'visible-note',
      },
      'audit event',
    );

    const raw = output();
    for (const secret of [
      'SECRET_COOKIE',
      'SECRET_BEARER',
      'SECRET_CSRF',
      'SECRET_API_KEY',
      'SECRET_SET_COOKIE',
      '9876544821',
      'aarav.canary@gmail.com',
      '123456789092',
      'ABCDE1234F',
      'SECRET_SESSION_TOKEN',
      'SECRET_CIPHERTEXT',
      'top-level-canary@example.com',
      'SECRET_PII_KEY',
    ]) {
      expect(raw).not.toContain(secret);
    }

    const lines = raw.trim().split('\n').map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      level: 30,
      service: 'educrm-api',
      env: 'production',
      msg: 'audit event',
      note: 'visible-note',
      phone: '[redacted]',
      rawEmail: '[redacted]',
      piiEncryptionKey: '[redacted]',
      user: {
        phone: '[redacted]',
        email: '[redacted]',
        aadhaar: '[redacted]',
        pan: '[redacted]',
        sessionToken: '[redacted]',
        ciphertext: '[redacted]',
      },
    });
    expect(JSON.stringify(lines[0]?.req)).not.toContain('SECRET');
  });

  it('redacts every declared sensitive key at top level and nested depths', () => {
    const { stream, output } = captureLogs();
    const env = loadEnv(validEnv({ NODE_ENV: 'production' }));
    const logger = pino(buildLoggerOptions(env), stream);

    const canaries = SENSITIVE_LOG_KEYS.map((key, index) => `canary-${key}-${index}`);
    const topLevel = Object.fromEntries(SENSITIVE_LOG_KEYS.map((key, index) => [key, canaries[index]]));
    const nested = {
      lead: Object.fromEntries(SENSITIVE_LOG_KEYS.map((key, index) => [key, canaries[index]])),
      deep: { wrapper: { value: 'safe' } },
    };
    const deeper = { outer: { inner: { phone: 'deep-canary-9876543210' } } };
    logger.info({ ...topLevel, ...nested, ...deeper }, 'sensitive fields');

    const raw = output();
    for (const canary of canaries) {
      expect(raw).not.toContain(canary);
    }
    expect(raw).not.toContain('deep-canary-9876543210');
  });

  it('sets log level and base metadata by environment', () => {
    const production = buildLoggerOptions(loadEnv(validEnv({ NODE_ENV: 'production' })));
    expect(production.level).toBe('info');
    expect(production.base).toEqual({ service: 'educrm-api', env: 'production' });

    const development = buildLoggerOptions(loadEnv(validEnv({ NODE_ENV: 'development' })));
    expect(development.level).toBe('debug');
    expect(development.base).toEqual({ service: 'educrm-api', env: 'development' });

    const testEnv = buildLoggerOptions(loadEnv(validEnv({ NODE_ENV: 'test' })));
    expect(testEnv.level).toBe('silent');
  });
});
