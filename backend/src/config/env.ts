import { isIP } from 'node:net';
import { resolve } from 'node:path';
import { z } from 'zod';

const BASE64_PATTERN = /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;

function decodeBase64Bytes(value: string): number | null {
  if (value.length === 0 || !BASE64_PATTERN.test(value)) {
    return null;
  }
  return Buffer.from(value, 'base64').byteLength;
}

function isValidBase64Key(value: string, minBytes: number): boolean {
  const bytes = decodeBase64Bytes(value);
  return bytes !== null && bytes >= minBytes;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

function isPostgresUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === 'postgres:' || url.protocol === 'postgresql:';
  } catch {
    return false;
  }
}

function isValidCidrList(value: string): boolean {
  const entries = value.split(',').map((entry) => entry.trim());
  if (entries.length === 0) {
    return false;
  }
  return entries.every((entry) => {
    if (entry.length === 0) {
      return false;
    }
    const parts = entry.split('/');
    const address = parts[0];
    if (address === undefined || parts.length > 2) {
      return false;
    }
    const family = isIP(address);
    if (family === 0) {
      return false;
    }
    const prefix = parts[1];
    if (prefix === undefined) {
      return true;
    }
    if (!/^\d{1,3}$/.test(prefix)) {
      return false;
    }
    const prefixLength = Number(prefix);
    return prefixLength >= 0 && prefixLength <= (family === 4 ? 32 : 128);
  });
}

const booleanString = (defaultValue: 'true' | 'false') =>
  z
    .enum(['true', 'false'])
    .default(defaultValue)
    .transform((value) => value === 'true');

const timeOfDay = (defaultValue: string) =>
  z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Must be a 24-hour HH:MM time in IST')
    .default(defaultValue);

const optionalLoginPassword = () =>
  z
    .string()
    .optional()
    .transform((value) => (value !== undefined && value.trim().length > 0 ? value : undefined))
    .refine(
      (value) => value === undefined || value.startsWith('scrypt:') || value.length >= 8,
      'Must be at least 8 characters (or a scrypt:<salt>:<hash> digest) when set',
    );

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),

    DATABASE_URL: z.string().refine(isPostgresUrl, 'Must be a postgres:// or postgresql:// URL'),
    DIRECT_URL: z
      .string()
      .refine(isPostgresUrl, 'Must be a postgres:// or postgresql:// URL')
      .optional(),

    PII_ENCRYPTION_KEY: z
      .string()
      .refine((value) => decodeBase64Bytes(value) === 32, 'Must be a base64-encoded 32-byte key'),
    BLIND_INDEX_HMAC_KEY: z
      .string()
      .refine((value) => isValidBase64Key(value, 32), 'Must be a base64-encoded key of at least 32 bytes'),
    SESSION_SECRET: z.string().min(32, 'Must be at least 32 characters'),
    WEBHOOK_SIGNING_SECRET: z.string().min(32, 'Must be at least 32 characters'),

    DEFAULT_TENANT_ID: z.string().uuid('Must be a valid UUID'),

    CHANNEL_MODE: z.enum(['mock', 'live']).default('mock'),
    DEMO_MODE: booleanString('true'),
    ALLOW_DEMO_ROLE_SWITCH: booleanString('false'),
    ALLOW_SYNCED_PASSKEYS: booleanString('false'),
    PASSKEY_BOOTSTRAP_TOKEN: z
      .string()
      .optional()
      .transform((value) => (value !== undefined && value.trim().length > 0 ? value.trim() : undefined))
      .refine(
        (value) => value === undefined || value.length >= 24,
        'Must be at least 24 characters when set',
      ),
    LOGIN_PASSWORD: optionalLoginPassword(),
    LOGIN_PASSWORD_COUNSELLOR: optionalLoginPassword(),
    LOGIN_PASSWORD_TEAM_LEAD: optionalLoginPassword(),
    LOGIN_PASSWORD_MANAGER: optionalLoginPassword(),
    LOGIN_PASSWORD_DPO: optionalLoginPassword(),
    LOGIN_PASSWORD_HASH: z
      .string()
      .optional()
      .transform((value) => (value !== undefined && value.trim().length > 0 ? value.trim() : undefined))
      .refine(
        (value) => value === undefined || value.startsWith('scrypt:'),
        'Must be a scrypt:<salt>:<hash> digest when set',
      ),

    OFFICE_IP_ALLOWLIST: z
      .string()
      .refine(isValidCidrList, 'Must be a comma-separated list of IPv4/IPv6 addresses or CIDRs')
      .default('0.0.0.0/0'),
    CORS_ORIGIN: z.string().refine(isHttpUrl, 'Must be an http:// or https:// origin').default('http://localhost:5173'),
    WEBAUTHN_RP_ID: z.string().min(1).default('localhost'),
    WEBAUTHN_ORIGIN: z.string().refine(isHttpUrl, 'Must be an http:// or https:// origin').default('http://localhost:5173'),
    TRAI_CALL_WINDOW_START: timeOfDay('09:00'),
    TRAI_CALL_WINDOW_END: timeOfDay('21:00'),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.ALLOW_DEMO_ROLE_SWITCH) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['ALLOW_DEMO_ROLE_SWITCH'],
        message: 'ALLOW_DEMO_ROLE_SWITCH must be false when NODE_ENV=production.',
      });
    }
  });

export interface Env {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  directUrl?: string;
  piiEncryptionKey: string;
  blindIndexHmacKey: string;
  sessionSecret: string;
  webhookSigningSecret: string;
  defaultTenantId: string;
  channelMode: 'mock' | 'live';
  demoMode: boolean;
  allowDemoRoleSwitch: boolean;
  allowSyncedPasskeys: boolean;
  passkeyBootstrapToken?: string;
  loginPassword?: string;
  loginPasswordCounsellor?: string;
  loginPasswordTeamLead?: string;
  loginPasswordManager?: string;
  loginPasswordDpo?: string;
  loginPasswordHash?: string;
  officeIpAllowlist: string;
  corsOrigin: string;
  webauthnRpId: string;
  webauthnOrigin: string;
  traiCallWindowStart: string;
  traiCallWindowEnd: string;
}

export interface EnvIssue {
  path: string;
  message: string;
}

export class EnvValidationError extends Error {
  readonly issues: EnvIssue[];

  constructor(issues: EnvIssue[]) {
    super(formatEnvIssues(issues));
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

export function formatEnvIssues(input: EnvValidationError | EnvIssue[]): string {
  const issues = Array.isArray(input) ? input : input.issues;
  const lines = issues.map((issue) => `  - ${issue.path}: ${issue.message}`);
  return `Invalid environment configuration:\n${lines.join('\n')}`;
}

export function loadEnv(raw: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse(raw);
  if (!result.success) {
    const issues: EnvIssue[] = result.error.issues.map((issue) => ({
      path: issue.path.length > 0 ? issue.path.map(String).join('.') : '(env)',
      message: issue.message,
    }));
    throw new EnvValidationError(issues);
  }
  const data = result.data;
  return {
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    databaseUrl: data.DATABASE_URL,
    directUrl: data.DIRECT_URL,
    piiEncryptionKey: data.PII_ENCRYPTION_KEY,
    blindIndexHmacKey: data.BLIND_INDEX_HMAC_KEY,
    sessionSecret: data.SESSION_SECRET,
    webhookSigningSecret: data.WEBHOOK_SIGNING_SECRET,
    defaultTenantId: data.DEFAULT_TENANT_ID,
    channelMode: data.CHANNEL_MODE,
    demoMode: data.DEMO_MODE,
    allowDemoRoleSwitch: data.ALLOW_DEMO_ROLE_SWITCH,
    allowSyncedPasskeys: data.ALLOW_SYNCED_PASSKEYS,
    passkeyBootstrapToken: data.PASSKEY_BOOTSTRAP_TOKEN,
    loginPassword: data.LOGIN_PASSWORD,
    loginPasswordCounsellor: data.LOGIN_PASSWORD_COUNSELLOR,
    loginPasswordTeamLead: data.LOGIN_PASSWORD_TEAM_LEAD,
    loginPasswordManager: data.LOGIN_PASSWORD_MANAGER,
    loginPasswordDpo: data.LOGIN_PASSWORD_DPO,
    loginPasswordHash: data.LOGIN_PASSWORD_HASH,
    officeIpAllowlist: data.OFFICE_IP_ALLOWLIST,
    corsOrigin: data.CORS_ORIGIN,
    webauthnRpId: data.WEBAUTHN_RP_ID,
    webauthnOrigin: data.WEBAUTHN_ORIGIN,
    traiCallWindowStart: data.TRAI_CALL_WINDOW_START,
    traiCallWindowEnd: data.TRAI_CALL_WINDOW_END,
  };
}

export function loadDotEnv(filePath: string = resolve(process.cwd(), '.env')): boolean {
  try {
    process.loadEnvFile(filePath);
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return false;
    }
    throw error;
  }
}
