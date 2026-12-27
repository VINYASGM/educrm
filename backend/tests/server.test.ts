import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { loadEnv } from '../src/config/env.js';
import { startServer } from '../src/server.js';
import { validEnv } from './helpers/envFixture.js';

const backendRoot = fileURLToPath(new URL('..', import.meta.url));
const serverEntry = fileURLToPath(new URL('../src/server.ts', import.meta.url));
const testEnv = loadEnv(validEnv({ NODE_ENV: 'test' }));

function childEnv(overrides: Record<string, string>): NodeJS.ProcessEnv {
  const safeKeys = [
    'PATH',
    'SYSTEMROOT',
    'TEMP',
    'TMP',
    'USERPROFILE',
    'APPDATA',
    'LOCALAPPDATA',
    'COMSPEC',
    'PATHEXT',
    'HOME',
  ];
  const env: NodeJS.ProcessEnv = {};
  for (const key of safeKeys) {
    const value = process.env[key];
    if (value !== undefined) {
      env[key] = value;
    }
  }
  return { ...env, ...overrides };
}

function runServerProcess(env: NodeJS.ProcessEnv): { status: number | null; output: string } {
  const result = spawnSync(process.execPath, ['--import', 'tsx', serverEntry], {
    cwd: backendRoot,
    env,
    encoding: 'utf8',
    timeout: 20_000,
  });
  return {
    status: result.status,
    output: `${result.stdout ?? ''}\n${result.stderr ?? ''}`,
  };
}

describe('server lifecycle', () => {
  it('listens on an ephemeral port, serves health routes, and closes idempotently', async () => {
    const checkDatabase = vi.fn(async () => undefined);
    const server = await startServer({
      env: testEnv,
      logger: false,
      host: '127.0.0.1',
      port: 0,
      registerSignalHandlers: false,
      checkDatabase,
    });

    try {
      expect(server.port).toBeGreaterThan(0);
      expect(server.url).toBe(`http://127.0.0.1:${server.port}`);

      const live = await fetch(`${server.url}/health/live`);
      expect(live.status).toBe(200);
      expect(await live.json()).toEqual({ status: 'ok' });
      expect(live.headers.get('x-content-type-options')).toBe('nosniff');
      expect(checkDatabase).not.toHaveBeenCalled();

      const ready = await fetch(`${server.url}/health/ready`);
      expect(ready.status).toBe(200);
      expect(await ready.json()).toEqual({ status: 'ok' });
      expect(checkDatabase).toHaveBeenCalledTimes(1);
    } finally {
      await Promise.all([server.close(), server.close()]);
    }

    await expect(fetch(`${server.url}/health/live`)).rejects.toThrow();
  });

  it('reports 503 on /health/ready while /health/live stays 200 when Postgres is unreachable', async () => {
    const unreachableEnv = loadEnv(
      validEnv({ NODE_ENV: 'test', DATABASE_URL: 'postgresql://educrm:educrm@127.0.0.1:1/educrm' }),
    );
    const server = await startServer({
      env: unreachableEnv,
      logger: false,
      host: '127.0.0.1',
      port: 0,
      registerSignalHandlers: false,
    });
    try {
      const live = await fetch(`${server.url}/health/live`);
      expect(live.status).toBe(200);
      expect(await live.json()).toEqual({ status: 'ok' });

      const ready = await fetch(`${server.url}/health/ready`, { signal: AbortSignal.timeout(5_000) });
      expect(ready.status).toBe(503);
      expect(ready.headers.get('content-type')).toBe('application/problem+json; charset=utf-8');
      expect(await ready.json()).toEqual({
        type: '/problems/service-unavailable',
        title: 'Service Unavailable',
        status: 503,
        detail: 'Database connectivity check failed.',
        instance: '/health/ready',
      });
    } finally {
      await server.close();
    }
  });

  it('registers graceful signal handlers by default and removes them on close', async () => {
    const sigtermBefore = process.listenerCount('SIGTERM');
    const sigintBefore = process.listenerCount('SIGINT');
    const server = await startServer({
      env: testEnv,
      logger: false,
      host: '127.0.0.1',
      port: 0,
      checkDatabase: async () => undefined,
    });
    expect(process.listenerCount('SIGTERM')).toBe(sigtermBefore + 1);
    expect(process.listenerCount('SIGINT')).toBe(sigintBefore + 1);
    await server.close();
    expect(process.listenerCount('SIGTERM')).toBe(sigtermBefore);
    expect(process.listenerCount('SIGINT')).toBe(sigintBefore);
  });
});

describe('server entrypoint fail-closed gates', () => {
  it('exits non-zero with a readable error when required env vars are missing', () => {
    const { status, output } = runServerProcess(childEnv({ NODE_ENV: 'test' }));
    expect(status).toBe(1);
    expect(output).toContain('Invalid environment configuration');
    expect(output).toContain('DATABASE_URL');
    expect(output).toContain('PII_ENCRYPTION_KEY');
    expect(output).not.toContain('at Object.');
  });

  it('exits non-zero on the production demo-role-switch guard and never echoes secrets', () => {
    const dangerous = validEnv({
      NODE_ENV: 'production',
      DEMO_MODE: 'false',
      ALLOW_DEMO_ROLE_SWITCH: 'true',
      SESSION_SECRET: 'very-secret-session-value-should-not-leak',
    });
    const { status, output } = runServerProcess(childEnv(dangerous as Record<string, string>));
    expect(status).toBe(1);
    expect(output).toContain('ALLOW_DEMO_ROLE_SWITCH');
    expect(output).not.toContain('very-secret-session-value-should-not-leak');
    expect(output).not.toContain(String(dangerous.PII_ENCRYPTION_KEY));
  });
});
