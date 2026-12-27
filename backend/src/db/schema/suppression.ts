import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { tenants } from './tenants.js';

export const suppressionBlocklist = pgTable(
  'suppression_blocklist',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    blindHash: text('blind_hash').notNull(),
    reason: text('reason').notNull(),
    sourceLeadToken: text('source_lead_token'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('suppression_blocklist_tenant_hash_unique').on(table.tenantId, table.blindHash),
    check('suppression_blocklist_blind_hash_check', sql`${table.blindHash} ~ '^[0-9a-f]{64}$'`),
    check('suppression_blocklist_reason_check', sql`length(btrim(${table.reason})) > 0`),
  ],
);

export type SuppressionBlocklistRecord = typeof suppressionBlocklist.$inferSelect;
export type NewSuppressionBlocklistRecord = typeof suppressionBlocklist.$inferInsert;
