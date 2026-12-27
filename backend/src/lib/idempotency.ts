import { createHash } from 'node:crypto';
import type { Pool as PgPool, PoolClient } from 'pg';
import { withTenantTx } from '../db/neonClient.js';
import type { TenantContext } from '../db/neonClient.js';
import { ProblemError } from './errors.js';

export const DEFAULT_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

type IdempotencyPool = Pick<PgPool, 'connect'>;

export interface ExecuteIdempotentOptions {
  scope: string;
  key: string;
  request: unknown;
  ttlMs?: number;
}

export interface IdempotentHandlerResponse<T = unknown> {
  statusCode: number;
  body: T;
}

export interface IdempotentResult<T = unknown> extends IdempotentHandlerResponse<T> {
  replayed: boolean;
}

interface IdempotencyRow {
  request_hash: string;
  response_status: number | null;
  response_body: unknown;
  is_expired: boolean;
}

function invalidJsonError(): Error {
  return new Error('Value must be JSON-serializable');
}

function serializeCanonical(value: unknown, seen: Set<object>): string {
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'string') {
    return JSON.stringify(value);
  }
  if (typeof value === 'boolean') {
    return value ? 'true' : 'false';
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw invalidJsonError();
    }
    return JSON.stringify(value);
  }
  if (typeof value === 'object') {
    const objectValue = value as object;
    if (seen.has(objectValue)) {
      throw new Error('Circular reference cannot be serialized as JSON');
    }
    seen.add(objectValue);
    try {
      if (Array.isArray(value)) {
        return `[${value.map((item) => serializeCanonical(item, seen)).join(',')}]`;
      }
      const record = value as Record<string, unknown>;
      const parts: string[] = [];
      for (const key of Object.keys(record).sort()) {
        const property = record[key];
        if (property === undefined) {
          throw invalidJsonError();
        }
        parts.push(`${JSON.stringify(key)}:${serializeCanonical(property, seen)}`);
      }
      return `{${parts.join(',')}}`;
    } finally {
      seen.delete(objectValue);
    }
  }
  throw invalidJsonError();
}

export function canonicalizeJson(value: unknown): string {
  return serializeCanonical(value, new Set<object>());
}

function computeRequestHash(request: unknown): string {
  let canonical: string;
  try {
    canonical = canonicalizeJson(request);
  } catch {
    throw new ProblemError(
      400,
      'invalid-idempotency-request',
      'Idempotency request payload must be JSON-serializable.',
    );
  }
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function requireNonEmptyString(value: unknown, field: 'key' | 'scope'): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ProblemError(
      400,
      field === 'key' ? 'invalid-idempotency-key' : 'invalid-idempotency-scope',
      `Idempotency ${field} must be a non-empty string.`,
    );
  }
  return value;
}

function resolveTtlMs(ttlMs: number | undefined): number {
  const resolved = ttlMs ?? DEFAULT_IDEMPOTENCY_TTL_MS;
  if (!Number.isSafeInteger(resolved) || resolved <= 0) {
    throw new ProblemError(
      400,
      'invalid-idempotency-ttl',
      'Idempotency TTL must be a positive integer number of milliseconds.',
    );
  }
  return resolved;
}

function serializeResponseBody<T>(body: T): string {
  try {
    return canonicalizeJson(body);
  } catch {
    throw new ProblemError(
      500,
      'invalid-idempotency-response',
      'Idempotency handler returned a body that is not JSON-serializable.',
    );
  }
}

function validateHandlerResponse<T>(response: IdempotentHandlerResponse<T>): void {
  if (
    response === null ||
    typeof response !== 'object' ||
    !Number.isInteger(response.statusCode) ||
    response.statusCode < 100 ||
    response.statusCode > 599
  ) {
    throw new ProblemError(
      500,
      'invalid-idempotency-response',
      'Idempotency handler returned an invalid HTTP status code.',
    );
  }
}

export async function executeIdempotent<T>(
  pool: IdempotencyPool,
  context: TenantContext,
  options: ExecuteIdempotentOptions,
  handler: (client: PoolClient) => Promise<IdempotentHandlerResponse<T>>,
): Promise<IdempotentResult<T>> {
  const scope = requireNonEmptyString(options.scope, 'scope');
  const key = requireNonEmptyString(options.key, 'key');
  const requestHash = computeRequestHash(options.request);
  const ttlMs = resolveTtlMs(options.ttlMs);
  const tenantId = context.tenantId;

  return withTenantTx(pool, context, async (client) => {
    const inserted = await client.query<{ inserted: number }>(
      `INSERT INTO idempotency_keys (tenant_id, scope, key, request_hash, expires_at)
       VALUES ($1, $2, $3, $4, now() + ($5::bigint * interval '1 millisecond'))
       ON CONFLICT (tenant_id, scope, key) DO NOTHING
       RETURNING 1 AS inserted`,
      [tenantId, scope, key, requestHash, ttlMs],
    );
    const ownsReservation = inserted.rowCount === 1;

    if (!ownsReservation) {
      const existingResult = await client.query<IdempotencyRow>(
        `SELECT request_hash, response_status, response_body, (expires_at <= now()) AS is_expired
           FROM idempotency_keys
          WHERE tenant_id = $1 AND scope = $2 AND key = $3
          FOR UPDATE`,
        [tenantId, scope, key],
      );
      const existing = existingResult.rows[0];
      if (existing === undefined) {
        throw new ProblemError(
          409,
          'idempotency-conflict',
          'Idempotency key reservation could not be resolved. Please retry.',
        );
      }

      if (!existing.is_expired) {
        if (existing.request_hash !== requestHash) {
          throw new ProblemError(
            409,
            'idempotency-key-conflict',
            'Idempotency key was already used with a different request payload.',
          );
        }
        if (existing.response_status !== null) {
          return {
            statusCode: existing.response_status,
            body: existing.response_body as T,
            replayed: true,
          };
        }
        throw new ProblemError(
          409,
          'idempotency-in-progress',
          'A request with this idempotency key is already in progress.',
        );
      }

      const takeover = await client.query(
        `UPDATE idempotency_keys
            SET request_hash = $4,
                response_status = NULL,
                response_body = NULL,
                created_at = now(),
                expires_at = now() + ($5::bigint * interval '1 millisecond')
          WHERE tenant_id = $1 AND scope = $2 AND key = $3`,
        [tenantId, scope, key, requestHash, ttlMs],
      );
      if (takeover.rowCount !== 1) {
        throw new ProblemError(
          409,
          'idempotency-conflict',
          'Idempotency key reservation could not be taken over. Please retry.',
        );
      }
    }

    const response = await handler(client);
    validateHandlerResponse(response);
    const bodyJson = serializeResponseBody(response.body);

    const persisted = await client.query(
      `UPDATE idempotency_keys
          SET response_status = $4, response_body = $5::jsonb
        WHERE tenant_id = $1 AND scope = $2 AND key = $3`,
      [tenantId, scope, key, response.statusCode, bodyJson],
    );
    if (persisted.rowCount !== 1) {
      throw new ProblemError(
        500,
        'idempotency-persist-failed',
        'Idempotency response could not be persisted.',
      );
    }

    return {
      statusCode: response.statusCode,
      body: response.body,
      replayed: false,
    };
  });
}
