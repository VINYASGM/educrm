import { randomBytes } from 'node:crypto';

export const DEMO_TENANT_ID = '00000000-0000-4000-8000-000000000001';

export function validEnv(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: 'test',
    PORT: '4000',
    DATABASE_URL: 'postgresql://educrm:educrm@127.0.0.1:5432/educrm',
    PII_ENCRYPTION_KEY: randomBytes(32).toString('base64'),
    BLIND_INDEX_HMAC_KEY: randomBytes(32).toString('base64'),
    SESSION_SECRET: 's'.repeat(32),
    DEFAULT_TENANT_ID: DEMO_TENANT_ID,
    WEBHOOK_SIGNING_SECRET: 'w'.repeat(32),
  };
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) {
      delete env[key];
    } else {
      env[key] = value;
    }
  }
  return env;
}

export function withoutKeys(...keys: string[]): NodeJS.ProcessEnv {
  return validEnv(Object.fromEntries(keys.map((key) => [key, undefined])));
}
