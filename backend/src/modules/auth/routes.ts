import { randomUUID } from 'node:crypto';
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from '@simplewebauthn/server';
import type { FastifyPluginAsync } from 'fastify';
import { ProblemError } from '../../lib/errors.js';
import { requireAuth, SESSION_COOKIE_NAME } from '../../plugins/authContext.js';
import {
  deriveCsrfToken,
  generateCsrfToken,
  hashSecretToken,
  verifyCsrfHash,
  verifySecretToken,
} from '../../plugins/csrf.js';
import type { UserRole } from '../../types/identity.js';
import { appendAuditEntry } from '../audit/auditService.js';
import {
  approveFailoverPass,
  endFailoverPass,
  hasActiveFailoverPass,
  requestFailoverPass,
} from './failoverService.js';
import { evaluateIpGate } from './ipGate.js';
import { offboardUser } from './offboardService.js';
import { resolveUserCode, verifyPassword } from './passwordAuth.js';
import { assertRoleAllowed } from './rbac.js';
import {
  demoRoleSchema,
  failoverRequestSchema,
  offboardBodySchema,
  passwordLoginSchema,
  uuidIdParamsSchema,
  webauthnBootstrapOptionsSchema,
  webauthnBootstrapVerifySchema,
  webauthnLoginOptionsSchema,
  webauthnLoginVerifySchema,
  webauthnRegisterVerifySchema,
} from './schemas.js';
import {
  buildAuthenticationOptions,
  buildRegistrationOptions,
  buildSessionCookie,
  createChallengeStore,
  generateSessionToken,
  maskClientIp,
  SESSION_TTL_SECONDS,
  verifyPasskeyAuthentication,
  verifyPasskeyRegistration,
  type ChallengeStore,
} from './webauthn.js';

export interface AuthRoutesOptions {
  demoMode: boolean;
  allowDemoRoleSwitch: boolean;
  allowSyncedPasskeys?: boolean;
  isProduction?: boolean;
  sessionSecret?: string;
  passkeyBootstrapToken?: string;
  loginPasswordHash?: string;
  rolePasswordHashes?: Partial<Record<UserRole, string>>;
  secureCookies: boolean;
  defaultTenantId?: string;
  webauthnRpId?: string;
  webauthnOrigin?: string;
  officeIpAllowlist?: readonly string[];
  challengeStore?: ChallengeStore;
}

interface DeviceRow {
  id: string;
  label: string;
  owner_name: string | null;
  passkey_type: string;
  ip_masked: string;
  last_seen_at: Date;
  status: 'active' | 'revoked';
}

function buildClearedCookie(secure: boolean): string {
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'SameSite=Strict', 'Max-Age=0'];
  if (secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

interface LoginUserRow {
  id: string;
  tenant_id: string;
  code: string;
  name: string;
  role: UserRole;
  workstation_label: string | null;
  is_active: boolean;
}

interface CredentialRow {
  id: string;
  credential_id: string;
  public_key: string;
  counter: number;
  label: string;
  status: 'active' | 'revoked';
}

export const authRoutes: FastifyPluginAsync<AuthRoutesOptions> = async (fastify, options) => {
  const challengeStore = options.challengeStore ?? createChallengeStore();
  const rpId = options.webauthnRpId ?? 'localhost';
  const expectedOrigin = options.webauthnOrigin ?? 'http://localhost:5173';
  const officeIpAllowlist = options.officeIpAllowlist ?? ['0.0.0.0/0'];

  fastify.post(
    '/api/v1/auth/login',
    { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } },
    async (request, reply) => {
      const tenantId = options.defaultTenantId;
      if (tenantId === undefined) {
        throw new ProblemError(500, 'missing-tenant-context', 'Default tenant is not configured.');
      }
      const hasAnyRoleHash =
        options.rolePasswordHashes !== undefined &&
        Object.values(options.rolePasswordHashes).some((h) => h !== undefined);
      if (!options.loginPasswordHash && !hasAnyRoleHash) {
        throw new ProblemError(
          403,
          'password-login-disabled',
          'Password login is disabled in this environment.',
        );
      }

      const body = passwordLoginSchema.parse(request.body);
      const userCode = resolveUserCode(body.email);
      const ipMasked = maskClientIp(request.ip);

      const outcome = await fastify.withTenantTx({ tenantId }, async (client) => {
        const userRes = await client.query<LoginUserRow>(
          `SELECT id, tenant_id, code, name, role, workstation_label, is_active
             FROM users
            WHERE tenant_id = $1 AND code = $2 AND is_active = true
            LIMIT 1`,
          [tenantId, userCode],
        );
        const user = userRes.rows[0];
        if (user === undefined) {
          throw new ProblemError(401, 'invalid-credentials', 'Invalid email or password.');
        }

        const expectedHash = options.rolePasswordHashes?.[user.role] ?? options.loginPasswordHash;
        if (!expectedHash || !verifyPassword(body.password, expectedHash)) {
          throw new ProblemError(401, 'invalid-credentials', 'Invalid email or password.');
        }

        const hasFailover = await hasActiveFailoverPass(client, tenantId, user.id);
        const gate = evaluateIpGate({
          ip: request.ip,
          allowlist: officeIpAllowlist,
          hasActiveFailover: hasFailover,
        });
        const workstationId = user.workstation_label ?? 'WEB-PASSWORD';
        if (!gate.allowed) {
          await appendAuditEntry(client, {
            tenantId,
            actorUserId: user.id,
            actorName: user.name,
            actorRole: user.role,
            workstationId,
            action: 'LOGIN_DENIED',
            leadToken: null,
            summary: `Blocked password login from unapproved egress IP (${ipMasked}).`,
            severity: 'critical',
          });
          return { allowed: false as const };
        }

        const existingDevice = await client.query<{ id: string }>(
          `SELECT id FROM devices
            WHERE tenant_id = $1 AND user_id = $2 AND status = 'active'
            ORDER BY last_seen_at DESC
            LIMIT 1`,
          [tenantId, user.id],
        );
        let deviceId = existingDevice.rows[0]?.id;
        if (deviceId === undefined) {
          const createdDevice = await client.query<{ id: string }>(
            `INSERT INTO devices
               (tenant_id, user_id, label, passkey_type, ip_masked, status)
             VALUES ($1, $2, $3, 'Platform TPM', $4, 'active')
             RETURNING id`,
            [tenantId, user.id, `${workstationId} (Password)`, ipMasked],
          );
          deviceId = createdDevice.rows[0]?.id;
          if (deviceId === undefined) {
            throw new Error('Failed to create session device record');
          }
        } else {
          await client.query(
            `UPDATE devices SET ip_masked = $3, last_seen_at = now(), updated_at = now()
              WHERE tenant_id = $1 AND id = $2`,
            [tenantId, deviceId, ipMasked],
          );
        }

        const sessionToken = generateSessionToken();
        const pendingSessionId = randomUUID();
        const csrfToken = options.sessionSecret
          ? deriveCsrfToken(options.sessionSecret, pendingSessionId)
          : generateCsrfToken();
        const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
        const insertedSession = await client.query<{ id: string }>(
          `INSERT INTO sessions
             (id, tenant_id, user_id, device_id, token_hash, csrf_hash, posture_state, ip_masked, expires_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING id`,
          [
            pendingSessionId,
            tenantId,
            user.id,
            deviceId,
            hashSecretToken(sessionToken),
            hashSecretToken(csrfToken),
            gate.postureState,
            ipMasked,
            expiresAt,
          ],
        );
        const sessionId = insertedSession.rows[0]?.id;
        if (sessionId === undefined) {
          throw new Error('Failed to create session');
        }

        await appendAuditEntry(client, {
          tenantId,
          actorUserId: user.id,
          actorName: user.name,
          actorRole: user.role,
          workstationId,
          action: 'LOGIN_SUCCEEDED',
          leadToken: null,
          summary: `Password login verified (${gate.postureState}) from ${ipMasked}.`,
          severity: gate.postureState === 'failover' ? 'warn' : 'info',
        });

        return {
          allowed: true as const,
          sessionToken,
          payload: {
            sessionId,
            actorId: user.id,
            actorName: user.name,
            role: user.role,
            workstationId,
            egressIpMasked: ipMasked,
            postureState: gate.postureState,
            csrfToken,
            auditActive: true,
            authMethod: 'password' as const,
          },
        };
      });

      if (!outcome.allowed) {
        throw new ProblemError(
          403,
          'ip-not-allowlisted',
          'Access denied: egress IP is outside the approved office allowlist and no Emergency Failover Pass is active.',
        );
      }

      reply.header(
        'set-cookie',
        buildSessionCookie(outcome.sessionToken, SESSION_TTL_SECONDS, options.secureCookies),
      );
      return outcome.payload;
    },
  );

  fastify.post('/api/v1/auth/webauthn/register/options', async (request) => {
    const auth = requireAuth(request);
    return request.withTenantTx(async (client) => {
      const userRes = await client.query<{ code: string; name: string }>(
        `SELECT code, name FROM users WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
        [auth.tenantId, auth.userId],
      );
      const user = userRes.rows[0];
      if (user === undefined) {
        throw new ProblemError(404, 'not-found', 'User account not found.');
      }
      const existing = await client.query<{ credential_id: string }>(
        `SELECT credential_id FROM devices
          WHERE tenant_id = $1 AND user_id = $2 AND status = 'active' AND credential_id IS NOT NULL`,
        [auth.tenantId, auth.userId],
      );
      const regOptions = await buildRegistrationOptions({
        rpId,
        userId: auth.userId,
        userCode: user.code,
        userName: user.name,
        existingCredentialIds: existing.rows.map((r) => r.credential_id),
      });
      const challengeId = challengeStore.put({
        challenge: regOptions.challenge,
        purpose: 'register',
        tenantId: auth.tenantId,
        userId: auth.userId,
      });
      return { challengeId, options: regOptions };
    });
  });

  fastify.post('/api/v1/auth/webauthn/register/verify', async (request) => {
    const auth = requireAuth(request);
    const body = webauthnRegisterVerifySchema.parse(request.body);
    const challenge = challengeStore.consume(body.challengeId, 'register');
    if (
      challenge === undefined ||
      challenge.tenantId !== auth.tenantId ||
      challenge.userId !== auth.userId
    ) {
      throw new ProblemError(401, 'webauthn-challenge-invalid', 'Registration challenge is invalid or expired.');
    }

    const verified = await verifyPasskeyRegistration({
      response: body.response as unknown as RegistrationResponseJSON,
      expectedChallenge: challenge.challenge,
      expectedOrigin,
      expectedRpId: rpId,
      rejectBackedUp: !options.allowSyncedPasskeys,
    });
    const ipMasked = maskClientIp(request.ip);

    return request.withTenantTx(async (client) => {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO devices
           (tenant_id, user_id, label, passkey_type, credential_id, public_key, counter, ip_masked, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active')
         RETURNING id`,
        [
          auth.tenantId,
          auth.userId,
          body.label,
          verified.passkeyType,
          verified.credentialId,
          verified.publicKeyB64,
          verified.counter,
          ipMasked,
        ],
      );
      const deviceId = inserted.rows[0]?.id;
      if (deviceId === undefined) {
        throw new Error('Failed to persist enrolled device');
      }

      await appendAuditEntry(client, {
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        actorName: auth.userName,
        actorRole: auth.role,
        workstationId: body.label,
        action: 'DEVICE_ENROLLED',
        leadToken: null,
        summary: `Enrolled ${verified.passkeyType} passkey on "${body.label}" (${ipMasked}).`,
        severity: 'info',
      });

      return {
        deviceId,
        label: body.label,
        passkeyType: verified.passkeyType,
        ipMasked,
        status: 'active' as const,
      };
    });
  });

  fastify.post('/api/v1/auth/webauthn/login/options', async (request) => {
    const tenantId = options.defaultTenantId;
    if (tenantId === undefined) {
      throw new ProblemError(500, 'missing-tenant-context', 'Default tenant is not configured.');
    }
    const { userCode } = webauthnLoginOptionsSchema.parse(request.body);

    return fastify.withTenantTx({ tenantId }, async (client) => {
      const userRes = await client.query<LoginUserRow>(
        `SELECT id, tenant_id, code, name, role, workstation_label, is_active
           FROM users
          WHERE tenant_id = $1 AND code = $2 AND is_active = true
          LIMIT 1`,
        [tenantId, userCode],
      );
      const user = userRes.rows[0];
      if (user === undefined) {
        throw new ProblemError(401, 'unauthorized', 'Invalid user code or no active passkey enrolled.');
      }
      const credsRes = await client.query<{ credential_id: string }>(
        `SELECT credential_id FROM devices
          WHERE tenant_id = $1 AND user_id = $2 AND status = 'active' AND credential_id IS NOT NULL`,
        [tenantId, user.id],
      );
      if (credsRes.rows.length === 0) {
        throw new ProblemError(401, 'unauthorized', 'Invalid user code or no active passkey enrolled.');
      }
      const authOptions = await buildAuthenticationOptions({
        rpId,
        allowCredentialIds: credsRes.rows.map((r) => r.credential_id),
      });
      const challengeId = challengeStore.put({
        challenge: authOptions.challenge,
        purpose: 'login',
        tenantId,
        userId: user.id,
      });
      return { challengeId, options: authOptions };
    });
  });

  fastify.post('/api/v1/auth/webauthn/login/verify', async (request, reply) => {
    const tenantId = options.defaultTenantId;
    if (tenantId === undefined) {
      throw new ProblemError(500, 'missing-tenant-context', 'Default tenant is not configured.');
    }
    const body = webauthnLoginVerifySchema.parse(request.body);
    const challenge = challengeStore.consume(body.challengeId, 'login');
    if (challenge === undefined || challenge.tenantId !== tenantId) {
      throw new ProblemError(401, 'webauthn-challenge-invalid', 'Authentication challenge is invalid or expired.');
    }

    const ipMasked = maskClientIp(request.ip);

    const outcome = await fastify.withTenantTx({ tenantId }, async (client) => {
      const userRes = await client.query<LoginUserRow>(
        `SELECT id, tenant_id, code, name, role, workstation_label, is_active
           FROM users
          WHERE tenant_id = $1 AND id = $2 AND is_active = true
          LIMIT 1`,
        [tenantId, challenge.userId],
      );
      const user = userRes.rows[0];
      if (user === undefined) {
        throw new ProblemError(401, 'unauthorized', 'Account is inactive or unavailable.');
      }

      const deviceRes = await client.query<CredentialRow>(
        `SELECT id, credential_id, public_key, counter, label, status
           FROM devices
          WHERE tenant_id = $1
            AND user_id = $2
            AND credential_id = $3
            AND status = 'active'
            AND public_key IS NOT NULL
          LIMIT 1`,
        [tenantId, user.id, body.response.id],
      );
      const device = deviceRes.rows[0];
      if (device === undefined) {
        throw new ProblemError(401, 'unauthorized', 'Registered passkey not found or revoked.');
      }

      const verified = await verifyPasskeyAuthentication({
        response: body.response as unknown as AuthenticationResponseJSON,
        expectedChallenge: challenge.challenge,
        expectedOrigin,
        expectedRpId: rpId,
        credentialId: device.credential_id,
        publicKeyB64: device.public_key,
        counter: device.counter,
      });

      const hasFailover = await hasActiveFailoverPass(client, tenantId, user.id);
      const gate = evaluateIpGate({
        ip: request.ip,
        allowlist: officeIpAllowlist,
        hasActiveFailover: hasFailover,
      });

      const workstationId = user.workstation_label ?? device.label;
      if (!gate.allowed) {
        await appendAuditEntry(client, {
          tenantId,
          actorUserId: user.id,
          actorName: user.name,
          actorRole: user.role,
          workstationId,
          action: 'LOGIN_DENIED',
          leadToken: null,
          summary: `Blocked passkey login from unapproved egress IP (${ipMasked}).`,
          severity: 'critical',
        });
        return { allowed: false as const };
      }

      await client.query(
        `UPDATE devices
            SET counter = $3, ip_masked = $4, last_seen_at = now(), updated_at = now()
          WHERE tenant_id = $1 AND id = $2`,
        [tenantId, device.id, verified.newCounter, ipMasked],
      );

      const sessionToken = generateSessionToken();
      const pendingSessionId = randomUUID();
      const csrfToken = options.sessionSecret
        ? deriveCsrfToken(options.sessionSecret, pendingSessionId)
        : generateCsrfToken();
      const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
      const insertedSession = await client.query<{ id: string }>(
        `INSERT INTO sessions
           (id, tenant_id, user_id, device_id, token_hash, csrf_hash, posture_state, ip_masked, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          pendingSessionId,
          tenantId,
          user.id,
          device.id,
          hashSecretToken(sessionToken),
          hashSecretToken(csrfToken),
          gate.postureState,
          ipMasked,
          expiresAt,
        ],
      );
      const sessionId = insertedSession.rows[0]?.id;
      if (sessionId === undefined) {
        throw new Error('Failed to create session');
      }

      await appendAuditEntry(client, {
        tenantId,
        actorUserId: user.id,
        actorName: user.name,
        actorRole: user.role,
        workstationId,
        action: 'LOGIN_SUCCEEDED',
        leadToken: null,
        summary: `Passkey login verified (${gate.postureState}) from ${ipMasked}.`,
        severity: gate.postureState === 'failover' ? 'warn' : 'info',
      });

      return {
        allowed: true as const,
        sessionToken,
        csrfToken,
        payload: {
          sessionId,
          actorId: user.id,
          actorName: user.name,
          role: user.role,
          workstationId,
          egressIpMasked: ipMasked,
          postureState: gate.postureState,
          csrfToken,
          auditActive: true,
        },
      };
    });

    if (!outcome.allowed) {
      throw new ProblemError(
        403,
        'ip-not-allowlisted',
        'Access denied: egress IP is outside the approved office allowlist and no Emergency Failover Pass is active.',
      );
    }

    reply.header(
      'set-cookie',
      buildSessionCookie(outcome.sessionToken, SESSION_TTL_SECONDS, options.secureCookies),
    );
    return outcome.payload;
  });

  const assertValidBootstrapToken = (provided: string): void => {
    const expected = options.passkeyBootstrapToken;
    if (!expected) {
      throw new ProblemError(
        403,
        'bootstrap-disabled',
        'First-time passkey bootstrap is disabled in this environment.',
      );
    }
    if (!verifySecretToken(provided, expected)) {
      throw new ProblemError(
        403,
        'bootstrap-token-invalid',
        'Invalid passkey bootstrap token.',
      );
    }
  };

  fastify.post('/api/v1/auth/webauthn/bootstrap/options', async (request) => {
    const tenantId = options.defaultTenantId;
    if (tenantId === undefined) {
      throw new ProblemError(500, 'missing-tenant-context', 'Default tenant is not configured.');
    }
    const { userCode, bootstrapToken } = webauthnBootstrapOptionsSchema.parse(request.body);
    assertValidBootstrapToken(bootstrapToken);

    return fastify.withTenantTx({ tenantId }, async (client) => {
      const userRes = await client.query<LoginUserRow>(
        `SELECT id, tenant_id, code, name, role, workstation_label, is_active
           FROM users
          WHERE tenant_id = $1 AND code = $2 AND is_active = true
          LIMIT 1`,
        [tenantId, userCode],
      );
      const user = userRes.rows[0];
      if (user === undefined) {
        throw new ProblemError(404, 'not-found', 'Active user account not found.');
      }

      const activeCreds = await client.query<{ credential_id: string }>(
        `SELECT credential_id FROM devices
          WHERE tenant_id = $1 AND user_id = $2 AND status = 'active' AND credential_id IS NOT NULL`,
        [tenantId, user.id],
      );
      if (activeCreds.rows.length > 0) {
        throw new ProblemError(
          409,
          'passkey-already-enrolled',
          'This account already has an active passkey. Sign in with your passkey to enrol additional devices.',
        );
      }

      const regOptions = await buildRegistrationOptions({
        rpId,
        userId: user.id,
        userCode: user.code,
        userName: user.name,
        existingCredentialIds: [],
      });
      const challengeId = challengeStore.put({
        challenge: regOptions.challenge,
        purpose: 'register',
        tenantId,
        userId: user.id,
      });
      return { challengeId, options: regOptions };
    });
  });

  fastify.post('/api/v1/auth/webauthn/bootstrap/verify', async (request, reply) => {
    const tenantId = options.defaultTenantId;
    if (tenantId === undefined) {
      throw new ProblemError(500, 'missing-tenant-context', 'Default tenant is not configured.');
    }
    const body = webauthnBootstrapVerifySchema.parse(request.body);
    assertValidBootstrapToken(body.bootstrapToken);

    const challenge = challengeStore.consume(body.challengeId, 'register');
    if (challenge === undefined || challenge.tenantId !== tenantId) {
      throw new ProblemError(401, 'webauthn-challenge-invalid', 'Registration challenge is invalid or expired.');
    }

    const verified = await verifyPasskeyRegistration({
      response: body.response as unknown as RegistrationResponseJSON,
      expectedChallenge: challenge.challenge,
      expectedOrigin,
      expectedRpId: rpId,
      rejectBackedUp: !options.allowSyncedPasskeys,
    });
    const ipMasked = maskClientIp(request.ip);

    const outcome = await fastify.withTenantTx({ tenantId }, async (client) => {
      const userRes = await client.query<LoginUserRow>(
        `SELECT id, tenant_id, code, name, role, workstation_label, is_active
           FROM users
          WHERE tenant_id = $1 AND id = $2 AND is_active = true
          LIMIT 1`,
        [tenantId, challenge.userId],
      );
      const user = userRes.rows[0];
      if (user === undefined) {
        throw new ProblemError(404, 'not-found', 'Active user account not found.');
      }

      const activeCreds = await client.query<{ credential_id: string }>(
        `SELECT credential_id FROM devices
          WHERE tenant_id = $1 AND user_id = $2 AND status = 'active' AND credential_id IS NOT NULL`,
        [tenantId, user.id],
      );
      if (activeCreds.rows.length > 0) {
        throw new ProblemError(
          409,
          'passkey-already-enrolled',
          'This account already has an active passkey. Sign in with your passkey to enrol additional devices.',
        );
      }

      const gate = evaluateIpGate({
        ip: request.ip,
        allowlist: officeIpAllowlist,
        hasActiveFailover: false,
      });
      if (!gate.allowed) {
        await appendAuditEntry(client, {
          tenantId,
          actorUserId: user.id,
          actorName: user.name,
          actorRole: user.role,
          workstationId: body.label,
          action: 'LOGIN_DENIED',
          leadToken: null,
          summary: `Blocked bootstrap passkey enrolment from unapproved egress IP (${ipMasked}).`,
          severity: 'critical',
        });
        return { allowed: false as const };
      }

      const insertedDevice = await client.query<{ id: string }>(
        `INSERT INTO devices
           (tenant_id, user_id, label, passkey_type, credential_id, public_key, counter, ip_masked, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active')
         RETURNING id`,
        [
          tenantId,
          user.id,
          body.label,
          verified.passkeyType,
          verified.credentialId,
          verified.publicKeyB64,
          verified.counter,
          ipMasked,
        ],
      );
      const deviceId = insertedDevice.rows[0]?.id;
      if (deviceId === undefined) {
        throw new Error('Failed to persist bootstrapped device');
      }

      const sessionToken = generateSessionToken();
      const pendingSessionId = randomUUID();
      const csrfToken = options.sessionSecret
        ? deriveCsrfToken(options.sessionSecret, pendingSessionId)
        : generateCsrfToken();
      const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);
      const insertedSession = await client.query<{ id: string }>(
        `INSERT INTO sessions
           (id, tenant_id, user_id, device_id, token_hash, csrf_hash, posture_state, ip_masked, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         RETURNING id`,
        [
          pendingSessionId,
          tenantId,
          user.id,
          deviceId,
          hashSecretToken(sessionToken),
          hashSecretToken(csrfToken),
          gate.postureState,
          ipMasked,
          expiresAt,
        ],
      );
      const sessionId = insertedSession.rows[0]?.id;
      if (sessionId === undefined) {
        throw new Error('Failed to create session');
      }

      const workstationId = user.workstation_label ?? body.label;
      await appendAuditEntry(client, {
        tenantId,
        actorUserId: user.id,
        actorName: user.name,
        actorRole: user.role,
        workstationId: body.label,
        action: 'DEVICE_ENROLLED',
        leadToken: null,
        summary: `Bootstrapped initial ${verified.passkeyType} passkey on "${body.label}" (${ipMasked}).`,
        severity: 'warn',
      });
      await appendAuditEntry(client, {
        tenantId,
        actorUserId: user.id,
        actorName: user.name,
        actorRole: user.role,
        workstationId,
        action: 'LOGIN_SUCCEEDED',
        leadToken: null,
        summary: `Initial bootstrap session started (${gate.postureState}) from ${ipMasked}.`,
        severity: 'info',
      });

      return {
        allowed: true as const,
        sessionToken,
        payload: {
          deviceId,
          label: body.label,
          passkeyType: verified.passkeyType,
          ipMasked,
          status: 'active' as const,
          sessionId,
          actorId: user.id,
          actorName: user.name,
          role: user.role,
          workstationId,
          egressIpMasked: ipMasked,
          postureState: gate.postureState,
          csrfToken,
          auditActive: true,
        },
      };
    });

    if (!outcome.allowed) {
      throw new ProblemError(
        403,
        'ip-not-allowlisted',
        'Access denied: egress IP is outside the approved office allowlist.',
      );
    }

    reply.header(
      'set-cookie',
      buildSessionCookie(outcome.sessionToken, SESSION_TTL_SECONDS, options.secureCookies),
    );
    return outcome.payload;
  });

  fastify.get('/api/v1/auth/session', async (request) => {
    const auth = requireAuth(request);
    let csrfToken: string | undefined;
    if (options.sessionSecret) {
      const derived = deriveCsrfToken(options.sessionSecret, auth.sessionId);
      if (request.csrfExpectedHash !== undefined && !verifyCsrfHash(derived, request.csrfExpectedHash)) {
        await request.withTenantTx(async (client) => {
          await client.query(
            `UPDATE sessions SET csrf_hash = $3 WHERE tenant_id = $1 AND id = $2`,
            [auth.tenantId, auth.sessionId, hashSecretToken(derived)],
          );
        });
      }
      csrfToken = derived;
    }
    return {
      sessionId: auth.sessionId,
      actorId: auth.userId,
      actorName: auth.userName,
      role: auth.role,
      workstationId: auth.workstationId,
      egressIpMasked: auth.ipMasked,
      postureState: auth.postureState,
      auditActive: true,
      ...(csrfToken !== undefined ? { csrfToken } : {}),
    };
  });

  fastify.post('/api/v1/auth/logout', async (request, reply) => {
    const auth = requireAuth(request);
    await request.withTenantTx(async (client) => {
      await client.query(
        `UPDATE sessions SET revoked_at = now() WHERE tenant_id = $1 AND id = $2 AND revoked_at IS NULL`,
        [auth.tenantId, auth.sessionId],
      );
    });
    reply.header('set-cookie', buildClearedCookie(options.secureCookies));
    return { loggedOut: true };
  });

  fastify.post('/api/v1/auth/demo-role', async (request) => {
    if (options.isProduction || !options.demoMode || !options.allowDemoRoleSwitch) {
      throw new ProblemError(
        403,
        'demo-role-switch-disabled',
        'Demo role switching is disabled in this environment.',
      );
    }
    const auth = requireAuth(request);
    const { role } = demoRoleSchema.parse(request.body);

    await request.withTenantTx(async (client) => {
      await client.query(
        `UPDATE users SET role = $3, updated_at = now() WHERE tenant_id = $1 AND id = $2`,
        [auth.tenantId, auth.userId, role],
      );
      await appendAuditEntry(client, {
        tenantId: auth.tenantId,
        actorUserId: auth.userId,
        actorName: auth.userName,
        actorRole: auth.role,
        workstationId: auth.workstationId,
        action: 'ROLE_SWITCHED',
        leadToken: null,
        summary: `Switched demo role from ${auth.role} to ${role}.`,
        severity: 'warn',
      });
    });

    return { role, switched: true };
  });

  fastify.get('/api/v1/security/devices', async (request) => {
    const auth = requireAuth(request);
    assertRoleAllowed(auth.role, ['manager', 'dpo']);

    return request.withTenantTx(async (client) => {
      const result = await client.query<DeviceRow>(
        `SELECT d.id, d.label, u.name AS owner_name, d.passkey_type, d.ip_masked, d.last_seen_at, d.status
           FROM devices d
           LEFT JOIN users u ON u.id = d.user_id AND u.tenant_id = d.tenant_id
          WHERE d.tenant_id = $1
          ORDER BY d.last_seen_at DESC`,
        [auth.tenantId],
      );
      return {
        items: result.rows.map((row) => ({
          id: row.id,
          label: row.label,
          ownerName: row.owner_name ?? 'Floor Rotation',
          passkeyType: row.passkey_type,
          ipMasked: row.ip_masked,
          lastSeen: (row.last_seen_at instanceof Date ? row.last_seen_at : new Date(row.last_seen_at)).toISOString(),
          status: row.status,
        })),
      };
    });
  });

  fastify.post('/api/v1/security/failover/request', async (request) => {
    const auth = requireAuth(request);
    const { reason } = failoverRequestSchema.parse(request.body);

    return request.withTenantTx((client) =>
      requestFailoverPass(client, {
        tenantId: auth.tenantId,
        beneficiaryUserId: auth.userId,
        requesterUserId: auth.userId,
        actorName: auth.userName,
        actorRole: auth.role,
        workstationId: auth.workstationId,
        reason,
      }),
    );
  });

  fastify.post('/api/v1/security/failover/:id/approve', async (request) => {
    const auth = requireAuth(request);
    assertRoleAllowed(auth.role, ['manager', 'dpo']);
    const { id } = uuidIdParamsSchema.parse(request.params);

    return request.withTenantTx((client) =>
      approveFailoverPass(client, {
        tenantId: auth.tenantId,
        passId: id,
        approverUserId: auth.userId,
        actorName: auth.userName,
        actorRole: auth.role,
        workstationId: auth.workstationId,
      }),
    );
  });

  fastify.post('/api/v1/security/failover/:id/end', async (request) => {
    const auth = requireAuth(request);
    assertRoleAllowed(auth.role, ['manager', 'dpo']);
    const { id } = uuidIdParamsSchema.parse(request.params);

    return request.withTenantTx((client) =>
      endFailoverPass(client, {
        tenantId: auth.tenantId,
        passId: id,
        actorUserId: auth.userId,
        actorName: auth.userName,
        actorRole: auth.role,
        workstationId: auth.workstationId,
      }),
    );
  });

  fastify.post('/api/v1/admin/users/:id/offboard', async (request) => {
    const auth = requireAuth(request);
    assertRoleAllowed(auth.role, ['manager']);
    const { id } = uuidIdParamsSchema.parse(request.params);
    const { reassignToUserId } = offboardBodySchema.parse(request.body);

    return request.withTenantTx((client) =>
      offboardUser(client, {
        tenantId: auth.tenantId,
        targetUserId: id,
        reassignToUserId,
        actorUserId: auth.userId,
        actorName: auth.userName,
        actorRole: auth.role,
        workstationId: auth.workstationId,
      }),
    );
  });
};
