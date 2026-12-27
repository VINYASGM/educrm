import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv as parseDotEnv } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  EnvValidationError,
  formatEnvIssues,
  loadDotEnv,
  loadEnv,
} from '../src/config/env.js';
import { DEMO_TENANT_ID, validEnv, withoutKeys } from './helpers/envFixture.js';

function expectEnvFailure(raw: NodeJS.ProcessEnv): EnvValidationError {
  try {
    loadEnv(raw);
  } catch (error) {
    expect(error).toBeInstanceOf(EnvValidationError);
    return error as EnvValidationError;
  }
  throw new Error('Expected loadEnv to throw EnvValidationError');
}

function issuePaths(error: EnvValidationError): string[] {
  return error.issues.map((issue) => issue.path);
}

describe('environment validation', () => {
  it('parses a complete environment and coerces PORT', () => {
    const env = loadEnv(validEnv({ PORT: '10000', NODE_ENV: 'production' }));
    expect(env.nodeEnv).toBe('production');
    expect(env.port).toBe(10000);
    expect(env.databaseUrl).toContain('postgresql://');
    expect(env.directUrl).toBeUndefined();
    expect(env.defaultTenantId).toBe(DEMO_TENANT_ID);
    expect(env.demoMode).toBe(true);
  });

  it('applies documented demo-safe defaults for optional variables', () => {
    const env = loadEnv(withoutKeys('NODE_ENV', 'PORT'));
    expect(env).toMatchObject({
      nodeEnv: 'development',
      port: 4000,
      channelMode: 'mock',
      demoMode: true,
      allowDemoRoleSwitch: false,
      officeIpAllowlist: '0.0.0.0/0',
      corsOrigin: 'http://localhost:5173',
      webauthnRpId: 'localhost',
      webauthnOrigin: 'http://localhost:5173',
      traiCallWindowStart: '09:00',
      traiCallWindowEnd: '21:00',
    });
  });

  it('fails loudly when required variables are missing, naming every variable', () => {
    const error = expectEnvFailure({});
    expect(issuePaths(error)).toEqual(
      expect.arrayContaining([
        'DATABASE_URL',
        'PII_ENCRYPTION_KEY',
        'BLIND_INDEX_HMAC_KEY',
        'SESSION_SECRET',
        'DEFAULT_TENANT_ID',
        'WEBHOOK_SIGNING_SECRET',
      ]),
    );
    const message = formatEnvIssues(error);
    expect(message).toMatch(/Invalid environment configuration/);
    expect(message).toContain('DATABASE_URL');
    expect(message).toContain('SESSION_SECRET');
  });

  it('never echoes secret values in validation messages', () => {
    const weakSecret = 'weak-secret-XYZ-123';
    const error = expectEnvFailure(validEnv({ SESSION_SECRET: weakSecret }));
    expect(issuePaths(error)).toContain('SESSION_SECRET');
    expect(formatEnvIssues(error)).not.toContain(weakSecret);

    const badKey = 'not-a-valid-key-VERY-SECRET';
    const keyError = expectEnvFailure(validEnv({ PII_ENCRYPTION_KEY: badKey }));
    expect(issuePaths(keyError)).toContain('PII_ENCRYPTION_KEY');
    expect(formatEnvIssues(keyError)).not.toContain(badKey);
  });

  it('requires PII_ENCRYPTION_KEY to be exactly a 32-byte base64 key', () => {
    expectEnvFailure(validEnv({ PII_ENCRYPTION_KEY: randomBytes(16).toString('base64') }));
    expectEnvFailure(validEnv({ PII_ENCRYPTION_KEY: randomBytes(33).toString('base64') }));
    expectEnvFailure(validEnv({ PII_ENCRYPTION_KEY: 'not base64 !!!' }));
    expect(() => loadEnv(validEnv({ PII_ENCRYPTION_KEY: randomBytes(32).toString('base64') }))).not.toThrow();
  });

  it('requires BLIND_INDEX_HMAC_KEY to be at least 32 bytes of base64', () => {
    expectEnvFailure(validEnv({ BLIND_INDEX_HMAC_KEY: randomBytes(31).toString('base64') }));
    expectEnvFailure(validEnv({ BLIND_INDEX_HMAC_KEY: `${'a'.repeat(43)}_` }));
    expect(() => loadEnv(validEnv({ BLIND_INDEX_HMAC_KEY: randomBytes(64).toString('base64') }))).not.toThrow();
  });

  it('validates secrets, tenant id, URLs, ports, windows, and booleans', () => {
    expectEnvFailure(validEnv({ SESSION_SECRET: 'short' }));
    expectEnvFailure(validEnv({ WEBHOOK_SIGNING_SECRET: 'short' }));
    expectEnvFailure(validEnv({ DEFAULT_TENANT_ID: 'tenant-a' }));
    expectEnvFailure(validEnv({ DATABASE_URL: 'mysql://user:pass@localhost/db' }));
    expectEnvFailure(validEnv({ DATABASE_URL: 'not-a-url' }));
    expectEnvFailure(validEnv({ DIRECT_URL: 'http://localhost:5432/db' }));
    expect(() => loadEnv(validEnv({ DIRECT_URL: 'postgres://user:pass@localhost:5432/db' }))).not.toThrow();
    expectEnvFailure(validEnv({ PORT: '0' }));
    expectEnvFailure(validEnv({ PORT: '70000' }));
    expectEnvFailure(validEnv({ PORT: 'abc' }));
    expectEnvFailure(validEnv({ TRAI_CALL_WINDOW_START: '9:00' }));
    expectEnvFailure(validEnv({ TRAI_CALL_WINDOW_END: '25:00' }));
    expectEnvFailure(validEnv({ CORS_ORIGIN: 'localhost:5173' }));
    expectEnvFailure(validEnv({ DEMO_MODE: 'yes' }));
    expectEnvFailure(validEnv({ OFFICE_IP_ALLOWLIST: '0.0.0.0/0,not-a-cidr' }));
    expectEnvFailure(validEnv({ OFFICE_IP_ALLOWLIST: '10.0.0.0/33' }));
    expect(() => loadEnv(validEnv({ OFFICE_IP_ALLOWLIST: '10.0.0.0/8, 2401:4900::/32' }))).not.toThrow();
  });

  it('hard-fails production + ALLOW_DEMO_ROLE_SWITCH=true regardless of DEMO_MODE', () => {
    const error = expectEnvFailure(
      validEnv({ NODE_ENV: 'production', DEMO_MODE: 'false', ALLOW_DEMO_ROLE_SWITCH: 'true' }),
    );
    expect(issuePaths(error)).toContain('ALLOW_DEMO_ROLE_SWITCH');
    expect(error.message).toMatch(/ALLOW_DEMO_ROLE_SWITCH/);

    const errorDemo = expectEnvFailure(
      validEnv({ NODE_ENV: 'production', DEMO_MODE: 'true', ALLOW_DEMO_ROLE_SWITCH: 'true' }),
    );
    expect(issuePaths(errorDemo)).toContain('ALLOW_DEMO_ROLE_SWITCH');

    expect(() =>
      loadEnv(validEnv({ NODE_ENV: 'production', DEMO_MODE: 'false', ALLOW_DEMO_ROLE_SWITCH: 'false' })),
    ).not.toThrow();
    expect(() =>
      loadEnv(validEnv({ NODE_ENV: 'production', DEMO_MODE: 'true', ALLOW_DEMO_ROLE_SWITCH: 'false' })),
    ).not.toThrow();
  });

  it('validates PASSKEY_BOOTSTRAP_TOKEN minimum length when configured', () => {
    expectEnvFailure(validEnv({ PASSKEY_BOOTSTRAP_TOKEN: 'too-short' }));
    expect(loadEnv(validEnv({ PASSKEY_BOOTSTRAP_TOKEN: '   ' })).passkeyBootstrapToken).toBeUndefined();
    const token = 'b'.repeat(32);
    expect(loadEnv(validEnv({ PASSKEY_BOOTSTRAP_TOKEN: token })).passkeyBootstrapToken).toBe(token);
  });
});

describe('.env.example contract', () => {
  it('documents a complete configuration accepted by loadEnv', () => {
    const content = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
    const parsed = parseDotEnv(content);
    const env = loadEnv(parsed);
    expect(env.channelMode).toBe('mock');
    expect(env.port).toBe(4000);
    expect(env.defaultTenantId).toMatch(/^[0-9a-f-]{36}$/);
    expect(parsed.PII_ENCRYPTION_KEY).toBeTruthy();
    expect(parsed.BLIND_INDEX_HMAC_KEY).toBeTruthy();
    expect(content).toMatch(/NODE_ENV=development/);
  });
});

describe('loadDotEnv', () => {
  it('returns false when the file is missing and loads variables when present', async () => {
    expect(loadDotEnv(join(tmpdir(), `educrm-missing-${randomBytes(4).toString('hex')}.env`))).toBe(false);

    const key = `EDUCRM_DOTENV_TEST_${randomBytes(4).toString('hex')}`;
    const file = join(tmpdir(), `educrm-dotenv-${randomBytes(4).toString('hex')}.env`);
    await writeFile(file, `${key}=from-file\n`, 'utf8');
    try {
      expect(loadDotEnv(file)).toBe(true);
      expect(process.env[key]).toBe('from-file');
    } finally {
      delete process.env[key];
      await unlink(file).catch(() => undefined);
    }
  });
});
