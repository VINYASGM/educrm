import pino, { type LoggerOptions } from 'pino';
import type { Env } from '../config/env.js';

export const SENSITIVE_LOG_KEYS: readonly string[] = [
  'phone',
  'rawPhone',
  'mobile',
  'email',
  'rawEmail',
  'aadhaar',
  'pan',
  'apaar',
  'govtId',
  'pii',
  'password',
  'sessionToken',
  'csrfToken',
  'ciphertext',
  'plaintext',
  'piiEncryptionKey',
  'blindIndexHmacKey',
  'sessionSecret',
  'webhookSigningSecret',
];

const SENSITIVE_HEADER_PATHS: readonly string[] = [
  'req.headers.cookie',
  'req.headers.authorization',
  'req.headers["x-csrf-token"]',
  'req.headers["x-api-key"]',
  'req.headers["proxy-authorization"]',
  'res.headers["set-cookie"]',
  '*.headers.cookie',
  '*.headers.authorization',
  '*.headers["x-csrf-token"]',
  '*.headers["x-api-key"]',
  '*.headers["set-cookie"]',
];

function buildRedactPaths(): string[] {
  const paths = new Set<string>(SENSITIVE_HEADER_PATHS);
  for (const key of SENSITIVE_LOG_KEYS) {
    paths.add(key);
    paths.add(`*.${key}`);
    paths.add(`*.*.${key}`);
  }
  return [...paths];
}

const LEVEL_BY_ENV: Readonly<Record<Env['nodeEnv'], string>> = {
  development: 'debug',
  test: 'silent',
  production: 'info',
};

export function buildLoggerOptions(env: Env): LoggerOptions {
  return {
    level: LEVEL_BY_ENV[env.nodeEnv],
    base: { service: 'educrm-api', env: env.nodeEnv },
    timestamp: pino.stdTimeFunctions.isoTime,
    redact: {
      paths: buildRedactPaths(),
      censor: '[redacted]',
    },
  };
}
