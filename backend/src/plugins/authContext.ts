import fp from 'fastify-plugin';
import type { FastifyRequest } from 'fastify';
import type { Pool as PgPool } from 'pg';
import { withTenantTx } from '../db/neonClient.js';
import { ProblemError } from '../lib/errors.js';
import type { SecurityPostureState, UserRole } from '../types/identity.js';
import { hashSecretToken } from './csrf.js';

export const SESSION_COOKIE_NAME = 'educrm_session';

export interface AuthContext {
  sessionId: string;
  tenantId: string;
  userId: string;
  userName: string;
  role: UserRole;
  pod: string | null;
  deviceId: string;
  workstationId: string;
  postureState: SecurityPostureState;
  ipMasked: string;
}

export interface AuthContextPluginOptions {
  pool: Pick<PgPool, 'connect'>;
  defaultTenantId: string;
  now?: () => Date;
}

interface SessionLookupRow {
  session_id: string;
  tenant_id: string;
  user_id: string;
  user_name: string;
  role: UserRole;
  pod: string | null;
  device_id: string;
  workstation_label: string | null;
  device_status: 'active' | 'revoked';
  user_is_active: boolean;
  csrf_hash: string;
  posture_state: SecurityPostureState;
  ip_masked: string;
  expires_at: Date;
  revoked_at: Date | null;
}

export function parseSessionCookie(header: string | undefined): string | undefined {
  if (header === undefined || header.length === 0) {
    return undefined;
  }
  for (const part of header.split(';')) {
    const eqIndex = part.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }
    const name = part.slice(0, eqIndex).trim();
    if (name === SESSION_COOKIE_NAME) {
      const value = part.slice(eqIndex + 1).trim();
      return value.length > 0 ? value : undefined;
    }
  }
  return undefined;
}

export function requireAuth(request: FastifyRequest): AuthContext {
  if (request.auth === undefined) {
    throw new ProblemError(401, 'unauthorized', 'Authentication is required.', {
      instance: request.url,
    });
  }
  return request.auth;
}

export const authContextPlugin = fp(
  async (fastify, options: AuthContextPluginOptions) => {
    const getNow = options.now ?? (() => new Date());

    fastify.decorateRequest('auth', undefined);

    fastify.addHook('onRequest', async (request) => {
      const rawToken = parseSessionCookie(request.headers.cookie);
      if (rawToken === undefined) {
        return;
      }

      const tokenHash = hashSecretToken(rawToken);
      const row = await withTenantTx(
        options.pool,
        { tenantId: options.defaultTenantId },
        async (client) => {
          const result = await client.query<SessionLookupRow>(
            `SELECT s.id AS session_id,
                    s.tenant_id,
                    s.user_id,
                    u.name AS user_name,
                    u.role,
                    u.pod,
                    s.device_id,
                    COALESCE(u.workstation_label, d.label) AS workstation_label,
                    d.status AS device_status,
                    u.is_active AS user_is_active,
                    s.csrf_hash,
                    s.posture_state,
                    s.ip_masked,
                    s.expires_at,
                    s.revoked_at
               FROM sessions s
               JOIN users u ON u.id = s.user_id AND u.tenant_id = s.tenant_id
               JOIN devices d ON d.id = s.device_id AND d.tenant_id = s.tenant_id
              WHERE s.token_hash = $1
              LIMIT 1`,
            [tokenHash],
          );
          return result.rows[0];
        },
      );

      if (
        row === undefined ||
        row.revoked_at !== null ||
        row.expires_at.getTime() <= getNow().getTime() ||
        !row.user_is_active ||
        row.device_status !== 'active' ||
        row.posture_state === 'blocked'
      ) {
        throw new ProblemError(401, 'unauthorized', 'Session is invalid or expired.', {
          instance: request.url,
        });
      }

      request.auth = {
        sessionId: row.session_id,
        tenantId: row.tenant_id,
        userId: row.user_id,
        userName: row.user_name,
        role: row.role,
        pod: row.pod,
        deviceId: row.device_id,
        workstationId: row.workstation_label ?? 'UNKNOWN',
        postureState: row.posture_state,
        ipMasked: row.ip_masked,
      };
      request.tenantContext = {
        tenantId: row.tenant_id,
        userId: row.user_id,
        role: row.role,
      };
      request.csrfExpectedHash = row.csrf_hash;
    });
  },
  { name: 'auth-context' },
);
