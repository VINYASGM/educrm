import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Pool as PgPool } from 'pg';
import type { LoggerOptions } from 'pino';
import { createAdapterRegistry } from './adapters/registry.js';
import type { AdapterRegistry } from './adapters/types.js';
import { createEphemeralSandboxStorage } from './adapters/storage/ephemeralSandboxStorage.js';
import type { MediaStorageAdapter } from './adapters/storage/storageTypes.js';
import { loadEnv, type Env } from './config/env.js';
import { createPool, pingDatabase } from './db/neonClient.js';
import { buildLoggerOptions } from './lib/logger.js';
import { analyticsRoutes } from './modules/analytics/routes.js';
import { auditRoutes } from './modules/audit/routes.js';
import { authRoutes } from './modules/auth/routes.js';
import { hashPassword } from './modules/auth/passwordAuth.js';
import type { UserRole } from './types/identity.js';
import { calendarRoutes } from './modules/calendar/routes.js';
import { dpdpRoutes } from './modules/dpdp/routes.js';
import { healthRoutes } from './modules/health/routes.js';
import { jobsRoutes } from './modules/jobs/routes.js';
import { leadRoutes } from './modules/leads/routes.js';
import { leadWebhookRoutes } from './modules/leads/webhookRoutes.js';
import { mediaRoutes } from './modules/messaging/mediaRoutes.js';
import { messagingRoutes } from './modules/messaging/routes.js';
import { createWaCoalescer } from './modules/messaging/waCoalescer.js';
import { messagingWebhookRoutes } from './modules/messaging/webhookRoutes.js';
import { createTenantEventBus, type TenantEventBus } from './modules/stream/eventBus.js';
import { streamRoutes } from './modules/stream/routes.js';
import { templateRoutes } from './modules/templates/routes.js';
import { walkinRoutes } from './modules/walkin/routes.js';
import { authContextPlugin } from './plugins/authContext.js';
import { csrfPlugin } from './plugins/csrf.js';
import { errorHandlerPlugin } from './plugins/errorHandler.js';
import { rlsContextPlugin } from './plugins/rlsContext.js';
import { securityHeadersPlugin } from './plugins/securityHeaders.js';

const SAFE_REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/;

function resolveRequestId(request: IncomingMessage): string {
  const header = request.headers['x-request-id'];
  const candidate = Array.isArray(header) ? header[0] : header;
  if (candidate !== undefined && SAFE_REQUEST_ID_PATTERN.test(candidate)) {
    return candidate;
  }
  return randomUUID();
}

export interface BuildAppOptions {
  env?: Env;
  logger?: boolean | LoggerOptions;
  pool?: PgPool;
  checkDatabase?: () => Promise<void>;
  registry?: AdapterRegistry;
  storage?: MediaStorageAdapter;
  eventBus?: TenantEventBus;
  coalescer?: ReturnType<typeof createWaCoalescer>;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<FastifyInstance> {
  const env = options.env ?? loadEnv();

  const app = Fastify({
    logger: options.logger ?? buildLoggerOptions(env),
    trustProxy: true,
    bodyLimit: 1_048_576,
    requestIdHeader: false,
    genReqId: resolveRequestId,
  });

  app.decorate('config', env);

  await app.register(securityHeadersPlugin, { env });
  await app.register(errorHandlerPlugin);

  let pool = options.pool;
  let ownsPool = false;
  if (pool === undefined) {
    pool = createPool(env.databaseUrl);
    ownsPool = true;
  }
  if (ownsPool) {
    const ownedPool = pool;
    app.addHook('onClose', async () => {
      await ownedPool.end();
    });
  }

  const checkDatabase = options.checkDatabase ?? (() => pingDatabase(pool));
  const keyring = {
    activeKeyVersion: '1',
    keys: { '1': env.piiEncryptionKey },
  };
  const registry = options.registry ?? createAdapterRegistry(env.channelMode);
  const storage = options.storage ?? createEphemeralSandboxStorage();
  const eventBus = options.eventBus ?? createTenantEventBus();
  const coalescer = options.coalescer ?? createWaCoalescer();

  await app.register(rlsContextPlugin, { pool });
  await app.register(authContextPlugin, { pool, defaultTenantId: env.defaultTenantId });
  await app.register(csrfPlugin);

  await app.register(healthRoutes, { checkDatabase });
  await app.register(auditRoutes);
  const toPasswordHash = (value: string | undefined): string | undefined =>
    value === undefined ? undefined : value.startsWith('scrypt:') ? value : hashPassword(value);
  const loginPasswordHash = env.loginPasswordHash ?? toPasswordHash(env.loginPassword);
  const rolePasswordHashes: Partial<Record<UserRole, string>> = {};
  for (const [role, value] of [
    ['counsellor', env.loginPasswordCounsellor],
    ['team_lead', env.loginPasswordTeamLead],
    ['manager', env.loginPasswordManager],
    ['dpo', env.loginPasswordDpo],
  ] as const) {
    const hash = toPasswordHash(value);
    if (hash !== undefined) {
      rolePasswordHashes[role] = hash;
    }
  }

  await app.register(authRoutes, {
    demoMode: env.demoMode,
    allowDemoRoleSwitch: env.allowDemoRoleSwitch,
    allowSyncedPasskeys: env.allowSyncedPasskeys,
    isProduction: env.nodeEnv === 'production',
    sessionSecret: env.sessionSecret,
    passkeyBootstrapToken: env.passkeyBootstrapToken,
    loginPasswordHash,
    rolePasswordHashes: Object.keys(rolePasswordHashes).length > 0 ? rolePasswordHashes : undefined,
    secureCookies: env.nodeEnv === 'production',
    defaultTenantId: env.defaultTenantId,
    webauthnRpId: env.webauthnRpId,
    webauthnOrigin: env.webauthnOrigin,
    officeIpAllowlist: env.officeIpAllowlist.split(',').map((entry) => entry.trim()).filter(Boolean),
  });
  await app.register(leadRoutes, { keyring, hmacKey: env.blindIndexHmacKey });
  await app.register(leadWebhookRoutes, {
    defaultTenantId: env.defaultTenantId,
    webhookSecret: env.webhookSigningSecret,
    keyring,
    hmacKey: env.blindIndexHmacKey,
  });
  await app.register(walkinRoutes, {
    defaultTenantId: env.defaultTenantId,
    keyring,
    hmacKey: env.blindIndexHmacKey,
  });
  await app.register(templateRoutes);
  await app.register(messagingRoutes, { registry });
  await app.register(mediaRoutes, { storage });
  await app.register(messagingWebhookRoutes, { webhookSecret: env.webhookSigningSecret });
  await app.register(dpdpRoutes);
  await app.register(calendarRoutes);
  await app.register(analyticsRoutes);
  await app.register(streamRoutes, { eventBus });
  await app.register(jobsRoutes, { coalescer });

  return app;
}
