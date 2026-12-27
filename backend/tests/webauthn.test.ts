import Fastify from 'fastify';
import type { Pool as PgPool, PoolClient } from 'pg';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  verifyRegistrationResponse: vi.fn(),
  verifyAuthenticationResponse: vi.fn(),
}));

vi.mock('@simplewebauthn/server', async () => {
  const actual = await vi.importActual<typeof import('@simplewebauthn/server')>(
    '@simplewebauthn/server',
  );
  return {
    ...actual,
    verifyRegistrationResponse: mocks.verifyRegistrationResponse,
    verifyAuthenticationResponse: mocks.verifyAuthenticationResponse,
  };
});

import { authRoutes } from '../src/modules/auth/routes.js';
import {
  buildAuthenticationOptions,
  buildRegistrationOptions,
  buildSessionCookie,
  createChallengeStore,
  decodePublicKey,
  encodePublicKey,
  maskClientIp,
  verifyPasskeyAuthentication,
  verifyPasskeyRegistration,
} from '../src/modules/auth/webauthn.js';
import type { AuthContext } from '../src/plugins/authContext.js';
import { csrfPlugin, hashSecretToken } from '../src/plugins/csrf.js';
import { errorHandlerPlugin } from '../src/plugins/errorHandler.js';
import { rlsContextPlugin } from '../src/plugins/rlsContext.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DEVICE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SESSION_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const CSRF_TOKEN = 'valid-csrf-token-value-1234567890abcdef';

const SAMPLE_REG_RESPONSE = {
  id: 'cred-id-1',
  rawId: 'cred-id-1',
  type: 'public-key' as const,
  response: {
    clientDataJSON: 'Y2xpZW50',
    attestationObject: 'YXR0ZXN0',
  },
  clientExtensionResults: {},
  authenticatorAttachment: 'cross-platform' as const,
};

const SAMPLE_AUTH_RESPONSE = {
  id: 'cred-id-1',
  rawId: 'cred-id-1',
  type: 'public-key' as const,
  response: {
    clientDataJSON: 'Y2xpZW50',
    authenticatorData: 'YXV0aA',
    signature: 'c2ln',
  },
  clientExtensionResults: {},
};

function makeAuth(role: AuthContext['role'] = 'counsellor'): AuthContext {
  return {
    sessionId: SESSION_ID,
    tenantId: TENANT_ID,
    userId: USER_ID,
    userName: 'Riya Sharma',
    role,
    pod: 'Pod A',
    deviceId: DEVICE_ID,
    workstationId: 'BLR-DESK-01',
    postureState: 'verified',
    ipMasked: '103.21.•••.42',
  };
}

function makePool(handler: (sql: string, params?: unknown[]) => { rows: unknown[]; rowCount?: number }) {
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    const norm = sql.replace(/\s+/g, ' ').trim();
    if (norm === 'BEGIN' || norm === 'COMMIT' || norm === 'ROLLBACK' || norm.startsWith('SELECT set_config')) {
      return { rows: [], rowCount: 0 };
    }
    return handler(norm, params);
  });
  const release = vi.fn();
  const client = { query, release } as unknown as PoolClient;
  const connect = vi.fn(async () => client);
  return { pool: { connect } as unknown as PgPool, query };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('webauthn primitives', () => {
  it('enforces single-use consumption and TTL expiry in ChallengeStore', () => {
    let now = 1_000;
    const store = createChallengeStore(() => now, 2);

    const id1 = store.put({ challenge: 'c1', purpose: 'login', tenantId: TENANT_ID, userId: USER_ID }, 500);
    expect(store.consume(id1, 'register')).toBeUndefined();
    // Wrong purpose still consumes to prevent probing/replay.
    expect(store.consume(id1, 'login')).toBeUndefined();

    const id2 = store.put({ challenge: 'c2', purpose: 'login', tenantId: TENANT_ID, userId: USER_ID }, 500);
    expect(store.consume(id2, 'login')?.challenge).toBe('c2');
    expect(store.consume(id2, 'login')).toBeUndefined();

    const id3 = store.put({ challenge: 'c3', purpose: 'register', tenantId: TENANT_ID, userId: USER_ID }, 100);
    now = 1_200;
    expect(store.consume(id3, 'register')).toBeUndefined();
  });

  it('encodes/decodes public keys, masks IPs, and formats HttpOnly SameSite=Strict cookies', () => {
    const raw = new Uint8Array([1, 2, 3, 250, 251, 252]);
    const encoded = encodePublicKey(raw);
    expect(Array.from(decodePublicKey(encoded))).toEqual([1, 2, 3, 250, 251, 252]);

    expect(maskClientIp('103.21.44.42')).toBe('103.21.•••.42');
    expect(maskClientIp('::ffff:103.21.44.42')).toBe('103.21.•••.42');
    expect(maskClientIp('2001:db8::1')).toBe('2001:••••:1');

    const cookie = buildSessionCookie('tok_abc', 3600, true);
    expect(cookie).toContain('educrm_session=tok_abc');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Strict');
    expect(cookie).toContain('Secure');
  });

  it('generates real @simplewebauthn/server registration & auth options with userVerification=required', async () => {
    const reg = await buildRegistrationOptions({
      rpId: 'crm.example.com',
      userId: USER_ID,
      userCode: 'riya',
      userName: 'Riya Sharma',
      existingCredentialIds: ['cred-existing'],
    });
    expect(reg.rp.id).toBe('crm.example.com');
    expect(reg.authenticatorSelection?.userVerification).toBe('required');
    expect(reg.excludeCredentials?.map((c) => c.id)).toEqual(['cred-existing']);

    const auth = await buildAuthenticationOptions({
      rpId: 'crm.example.com',
      allowCredentialIds: ['cred-id-1'],
    });
    expect(auth.rpId).toBe('crm.example.com');
    expect(auth.userVerification).toBe('required');
    expect(auth.allowCredentials?.map((c) => c.id)).toEqual(['cred-id-1']);
  });

  it('rejects synced/backed-up passkeys and maps hardware vs platform TPM types', async () => {
    mocks.verifyRegistrationResponse.mockResolvedValueOnce({
      verified: true,
      registrationInfo: {
        credential: { id: 'cred-1', publicKey: new Uint8Array([9, 8, 7]), counter: 0 },
        credentialDeviceType: 'multiDevice',
        credentialBackedUp: true,
      },
    });
    await expect(
      verifyPasskeyRegistration({
        response: SAMPLE_REG_RESPONSE,
        expectedChallenge: 'chal',
        expectedOrigin: 'http://localhost:5173',
        expectedRpId: 'localhost',
      }),
    ).rejects.toMatchObject({ status: 403, code: 'synced-passkey-rejected' });

    mocks.verifyRegistrationResponse.mockResolvedValueOnce({
      verified: true,
      registrationInfo: {
        credential: { id: 'cred-synced', publicKey: new Uint8Array([9, 8, 7]), counter: 0 },
        credentialDeviceType: 'multiDevice',
        credentialBackedUp: true,
      },
    });
    const allowedSynced = await verifyPasskeyRegistration({
      response: SAMPLE_REG_RESPONSE,
      expectedChallenge: 'chal',
      expectedOrigin: 'http://localhost:5173',
      expectedRpId: 'localhost',
      rejectBackedUp: false,
    });
    expect(allowedSynced.credentialId).toBe('cred-synced');

    mocks.verifyRegistrationResponse.mockResolvedValueOnce({
      verified: true,
      registrationInfo: {
        credential: { id: 'cred-2', publicKey: new Uint8Array([4, 5, 6]), counter: 1 },
        credentialDeviceType: 'singleDevice',
        credentialBackedUp: false,
      },
    });
    const verified = await verifyPasskeyRegistration({
      response: { ...SAMPLE_REG_RESPONSE, authenticatorAttachment: 'platform' },
      expectedChallenge: 'chal',
      expectedOrigin: 'http://localhost:5173',
      expectedRpId: 'localhost',
    });
    expect(verified).toEqual({
      credentialId: 'cred-2',
      publicKeyB64: encodePublicKey(new Uint8Array([4, 5, 6])),
      counter: 1,
      passkeyType: 'Platform TPM',
    });
  });

  it('returns incremented counter on valid auth and throws 401 on invalid assertion', async () => {
    mocks.verifyAuthenticationResponse.mockResolvedValueOnce({
      verified: true,
      authenticationInfo: { newCounter: 5 },
    });
    const ok = await verifyPasskeyAuthentication({
      response: SAMPLE_AUTH_RESPONSE,
      expectedChallenge: 'chal',
      expectedOrigin: 'http://localhost:5173',
      expectedRpId: 'localhost',
      credentialId: 'cred-id-1',
      publicKeyB64: encodePublicKey(new Uint8Array([1, 2, 3])),
      counter: 4,
    });
    expect(ok).toEqual({ verified: true, newCounter: 5 });

    mocks.verifyAuthenticationResponse.mockRejectedValueOnce(new Error('bad sig'));
    await expect(
      verifyPasskeyAuthentication({
        response: SAMPLE_AUTH_RESPONSE,
        expectedChallenge: 'chal',
        expectedOrigin: 'http://localhost:5173',
        expectedRpId: 'localhost',
        credentialId: 'cred-id-1',
        publicKeyB64: encodePublicKey(new Uint8Array([1, 2, 3])),
        counter: 4,
      }),
    ).rejects.toMatchObject({ status: 401, code: 'webauthn-verification-failed' });
  });
});

describe('webauthn routes', () => {
  it('completes login/options -> login/verify, sets cookie + csrfToken, and blocks unallowlisted IP with LOGIN_DENIED audit', async () => {
    const auditActions: string[] = [];
    const { pool } = makePool((sql, params) => {
      if (sql.includes('FROM users')) {
        return {
          rows: [
            {
              id: USER_ID,
              tenant_id: TENANT_ID,
              code: 'riya',
              name: 'Riya Sharma',
              role: 'counsellor',
              workstation_label: 'BLR-DESK-01',
              is_active: true,
            },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes('FROM devices')) {
        return {
          rows: [
            {
              id: DEVICE_ID,
              credential_id: 'cred-id-1',
              public_key: encodePublicKey(new Uint8Array([1, 2, 3])),
              counter: 2,
              label: 'BLR-DESK-01',
              status: 'active',
            },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes('FROM failover_passes')) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes('INSERT INTO sessions')) {
        return { rows: [{ id: SESSION_ID }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO audit_log')) {
        if (typeof params?.[6] === 'string') {
          auditActions.push(params[6]);
        }
        return { rows: [{ id: 'aud-1' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    });

    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    await app.register(rlsContextPlugin, { pool });
    await app.register(csrfPlugin);
    await app.register(authRoutes, {
      demoMode: false,
      allowDemoRoleSwitch: false,
      secureCookies: true,
      defaultTenantId: TENANT_ID,
      webauthnRpId: 'localhost',
      webauthnOrigin: 'http://localhost:5173',
      officeIpAllowlist: ['10.0.0.0/8'],
    });

    // 1. Blocked unallowlisted IP (Fastify inject defaults to 127.0.0.1).
    const opt1 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/webauthn/login/options',
      payload: { userCode: 'riya' },
    });
    expect(opt1.statusCode).toBe(200);
    mocks.verifyAuthenticationResponse.mockResolvedValueOnce({
      verified: true,
      authenticationInfo: { newCounter: 3 },
    });
    const denied = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/webauthn/login/verify',
      payload: { challengeId: opt1.json().challengeId, response: SAMPLE_AUTH_RESPONSE },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json()).toMatchObject({ type: '/problems/ip-not-allowlisted' });
    expect(auditActions).toContain('LOGIN_DENIED');

    // 2. Allowlisted IP succeeds and sets HttpOnly; SameSite=Strict; Secure cookie + csrfToken.
    const opt2 = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/webauthn/login/options',
      payload: { userCode: 'riya' },
    });
    mocks.verifyAuthenticationResponse.mockResolvedValueOnce({
      verified: true,
      authenticationInfo: { newCounter: 4 },
    });
    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/webauthn/login/verify',
      remoteAddress: '10.1.2.3',
      payload: { challengeId: opt2.json().challengeId, response: SAMPLE_AUTH_RESPONSE },
    });
    expect(ok.statusCode).toBe(200);
    const setCookie = String(ok.headers['set-cookie']);
    expect(setCookie).toContain('educrm_session=');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain('Secure');
    expect(ok.json()).toMatchObject({
      sessionId: SESSION_ID,
      actorId: USER_ID,
      role: 'counsellor',
      postureState: 'verified',
      egressIpMasked: '10.1.•••.3',
    });
    expect(typeof ok.json().csrfToken).toBe('string');
    expect(auditActions).toContain('LOGIN_SUCCEEDED');
    await app.close();
  });

  it('enrolls a hardware-bound passkey for an authenticated session with DEVICE_ENROLLED audit', async () => {
    const auditActions: string[] = [];
    const { pool } = makePool((sql, params) => {
      if (sql.includes('SELECT code, name FROM users')) {
        return { rows: [{ code: 'riya', name: 'Riya Sharma' }], rowCount: 1 };
      }
      if (sql.includes('FROM devices')) {
        return { rows: [], rowCount: 0 };
      }
      if (sql.includes('INSERT INTO devices')) {
        return { rows: [{ id: DEVICE_ID }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO audit_log')) {
        if (typeof params?.[6] === 'string') {
          auditActions.push(params[6]);
        }
        return { rows: [{ id: 'aud-1' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    });

    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    await app.register(rlsContextPlugin, { pool });
    app.addHook('onRequest', async (request) => {
      const auth = makeAuth('counsellor');
      request.auth = auth;
      request.tenantContext = { tenantId: auth.tenantId, userId: auth.userId, role: auth.role };
      request.csrfExpectedHash = hashSecretToken(CSRF_TOKEN);
    });
    await app.register(csrfPlugin);
    await app.register(authRoutes, {
      demoMode: false,
      allowDemoRoleSwitch: false,
      secureCookies: false,
      defaultTenantId: TENANT_ID,
      webauthnRpId: 'localhost',
      webauthnOrigin: 'http://localhost:5173',
      officeIpAllowlist: ['0.0.0.0/0'],
    });

    const optRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/webauthn/register/options',
      headers: { 'x-csrf-token': CSRF_TOKEN },
    });
    expect(optRes.statusCode).toBe(200);

    mocks.verifyRegistrationResponse.mockResolvedValueOnce({
      verified: true,
      registrationInfo: {
        credential: { id: 'cred-new', publicKey: new Uint8Array([1, 2, 3]), counter: 0 },
        credentialDeviceType: 'singleDevice',
        credentialBackedUp: false,
      },
    });
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/webauthn/register/verify',
      headers: { 'x-csrf-token': CSRF_TOKEN },
      payload: {
        challengeId: optRes.json().challengeId,
        label: 'BLR-DESK-01',
        response: SAMPLE_REG_RESPONSE,
      },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json()).toMatchObject({
      deviceId: DEVICE_ID,
      label: 'BLR-DESK-01',
      passkeyType: 'Hardware WebAuthn',
      status: 'active',
    });
    expect(auditActions).toContain('DEVICE_ENROLLED');
    await app.close();
  });

  it('supports env-gated first-passkey bootstrap only when account has zero active passkeys', async () => {
    const BOOTSTRAP_TOKEN = 'bootstrap-secret-token-0123456789abcdef';
    const SESSION_SECRET = 'session-secret-key-0123456789abcdef012345';
    let hasEnrolledDevice = false;
    const auditActions: string[] = [];

    const { pool } = makePool((sql, params) => {
      if (sql.includes('FROM users')) {
        return {
          rows: [
            {
              id: USER_ID,
              tenant_id: TENANT_ID,
              code: 'usr_riya',
              name: 'Riya Sharma',
              role: 'counsellor',
              workstation_label: 'BLR-DESK-14',
              is_active: true,
            },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes('FROM devices')) {
        return hasEnrolledDevice
          ? { rows: [{ credential_id: 'cred-existing' }], rowCount: 1 }
          : { rows: [], rowCount: 0 };
      }
      if (sql.includes('INSERT INTO devices')) {
        hasEnrolledDevice = true;
        return { rows: [{ id: DEVICE_ID }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO sessions')) {
        return { rows: [{ id: SESSION_ID }], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO audit_log')) {
        if (typeof params?.[6] === 'string') {
          auditActions.push(params[6]);
        }
        return { rows: [{ id: 'aud-1' }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    });

    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    await app.register(rlsContextPlugin, { pool });
    await app.register(csrfPlugin);
    await app.register(authRoutes, {
      demoMode: false,
      allowDemoRoleSwitch: false,
      isProduction: true,
      sessionSecret: SESSION_SECRET,
      passkeyBootstrapToken: BOOTSTRAP_TOKEN,
      secureCookies: true,
      defaultTenantId: TENANT_ID,
      webauthnRpId: 'localhost',
      webauthnOrigin: 'http://localhost:5173',
      officeIpAllowlist: ['0.0.0.0/0'],
    });

    const badToken = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/webauthn/bootstrap/options',
      payload: { userCode: 'usr_riya', bootstrapToken: 'wrong-token' },
    });
    expect(badToken.statusCode).toBe(403);
    expect(badToken.json()).toMatchObject({ type: '/problems/bootstrap-token-invalid' });

    const optRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/webauthn/bootstrap/options',
      payload: { userCode: 'usr_riya', bootstrapToken: BOOTSTRAP_TOKEN },
    });
    expect(optRes.statusCode).toBe(200);

    mocks.verifyRegistrationResponse.mockResolvedValueOnce({
      verified: true,
      registrationInfo: {
        credential: { id: 'cred-boot-1', publicKey: new Uint8Array([1, 2, 3]), counter: 0 },
        credentialDeviceType: 'singleDevice',
        credentialBackedUp: false,
      },
    });
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/webauthn/bootstrap/verify',
      payload: {
        challengeId: optRes.json().challengeId,
        bootstrapToken: BOOTSTRAP_TOKEN,
        label: 'BLR-DESK-14',
        response: SAMPLE_REG_RESPONSE,
      },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(String(verifyRes.headers['set-cookie'])).toContain('educrm_session=');
    expect(typeof verifyRes.json().csrfToken).toBe('string');
    expect(auditActions).toContain('DEVICE_ENROLLED');
    expect(auditActions).toContain('LOGIN_SUCCEEDED');

    const alreadyEnrolled = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/webauthn/bootstrap/options',
      payload: { userCode: 'usr_riya', bootstrapToken: BOOTSTRAP_TOKEN },
    });
    expect(alreadyEnrolled.statusCode).toBe(409);
    expect(alreadyEnrolled.json()).toMatchObject({ type: '/problems/passkey-already-enrolled' });
    await app.close();
  });

  it('returns deterministic csrfToken from GET /auth/session and blocks /demo-role in production', async () => {
    const SESSION_SECRET = 'session-secret-key-0123456789abcdef012345';
    const { pool } = makePool(() => ({ rows: [], rowCount: 1 }));
    const app = Fastify({ logger: false });
    await app.register(errorHandlerPlugin);
    await app.register(rlsContextPlugin, { pool });
    app.addHook('onRequest', async (request) => {
      const auth = makeAuth('counsellor');
      request.auth = auth;
      request.tenantContext = { tenantId: auth.tenantId, userId: auth.userId, role: auth.role };
      request.csrfExpectedHash = hashSecretToken(CSRF_TOKEN);
    });
    await app.register(csrfPlugin);
    await app.register(authRoutes, {
      demoMode: true,
      allowDemoRoleSwitch: true,
      isProduction: true,
      sessionSecret: SESSION_SECRET,
      secureCookies: true,
      defaultTenantId: TENANT_ID,
      webauthnRpId: 'localhost',
      webauthnOrigin: 'http://localhost:5173',
      officeIpAllowlist: ['0.0.0.0/0'],
    });

    const s1 = await app.inject({ method: 'GET', url: '/api/v1/auth/session' });
    const s2 = await app.inject({ method: 'GET', url: '/api/v1/auth/session' });
    expect(s1.statusCode).toBe(200);
    expect(s1.json().csrfToken).toBeTruthy();
    expect(s1.json().csrfToken).toBe(s2.json().csrfToken);

    const demoSwitch = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/demo-role',
      headers: { 'x-csrf-token': CSRF_TOKEN },
      payload: { role: 'dpo' },
    });
    expect(demoSwitch.statusCode).toBe(403);
    expect(demoSwitch.json()).toMatchObject({ type: '/problems/demo-role-switch-disabled' });
    await app.close();
  });
});
