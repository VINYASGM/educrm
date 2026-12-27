import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { devices } from './devices.js';
import { tenants } from './tenants.js';
import { users } from './users.js';

export const offlineFairBatches = pgTable(
  'offline_fair_batches',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    clientBatchId: text('client_batch_id').notNull(),
    deviceId: uuid('device_id').references(() => devices.id, { onDelete: 'set null' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    captureMetadata: jsonb('capture_metadata')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    itemCount: integer('item_count').notNull().default(0),
    payloadHash: text('payload_hash').notNull(),
    status: text('status').notNull().default('received'),
    processedAt: timestamp('processed_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('offline_fair_batches_tenant_client_batch_unique').on(
      table.tenantId,
      table.clientBatchId,
    ),
    index('idx_offline_fair_batches_tenant_status').on(table.tenantId, table.status),
    check('offline_fair_batches_item_count_check', sql`${table.itemCount} >= 0`),
    check('offline_fair_batches_payload_hash_check', sql`${table.payloadHash} ~ '^[0-9a-f]{64}$'`),
    check(
      'offline_fair_batches_status_check',
      sql`${table.status} in ('received', 'processed', 'rejected')`,
    ),
    check(
      'offline_fair_batches_processed_at_check',
      sql`${table.status} <> 'processed' OR ${table.processedAt} IS NOT NULL`,
    ),
  ],
);

export type OfflineFairBatch = typeof offlineFairBatches.$inferSelect;
export type NewOfflineFairBatch = typeof offlineFairBatches.$inferInsert;
