import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { tenants } from './tenants.js';

export const idempotencyKeys = pgTable(
  'idempotency_keys',
  {
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    scope: text('scope').notNull(),
    key: text('key').notNull(),
    requestHash: text('request_hash').notNull(),
    responseStatus: integer('response_status'),
    responseBody: jsonb('response_body').$type<unknown>(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    primaryKey({
      columns: [table.tenantId, table.scope, table.key],
      name: 'idempotency_keys_pkey',
    }),
    index('idx_idempotency_keys_tenant_expires').on(table.tenantId, table.expiresAt),
    check('idempotency_keys_scope_check', sql`length(btrim(${table.scope})) > 0`),
    check('idempotency_keys_key_check', sql`length(btrim(${table.key})) > 0`),
    check('idempotency_keys_request_hash_check', sql`${table.requestHash} ~ '^[0-9a-f]{64}$'`),
    check(
      'idempotency_keys_response_status_check',
      sql`${table.responseStatus} IS NULL OR (${table.responseStatus} BETWEEN 100 AND 599)`,
    ),
    check('idempotency_keys_expiry_check', sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

export type IdempotencyKeyRecord = typeof idempotencyKeys.$inferSelect;
export type NewIdempotencyKeyRecord = typeof idempotencyKeys.$inferInsert;
