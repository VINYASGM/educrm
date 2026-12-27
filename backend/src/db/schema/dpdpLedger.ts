import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { leads } from './leads.js';
import { tenants } from './tenants.js';

export const dpdpLedger = pgTable(
  'dpdp_ledger',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    leadId: uuid('lead_id').references(() => leads.id, { onDelete: 'set null' }),
    leadToken: text('lead_token').notNull(),
    subjectLabel: text('subject_label').notNull(),
    state: text('state').notNull(),
    requestType: text('request_type').notNull(),
    requestedAt: timestamp('requested_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    slaDueAt: timestamp('sla_due_at', { withTimezone: true, mode: 'date' }).notNull(),
    purgeDueAt: timestamp('purge_due_at', { withTimezone: true, mode: 'date' }).notNull(),
    suppressedHashCount: integer('suppressed_hash_count').notNull().default(0),
    purgedAt: timestamp('purged_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_dpdp_ledger_tenant_state').on(table.tenantId, table.state),
    index('idx_dpdp_ledger_tenant_purge_due').on(table.tenantId, table.purgeDueAt),
    check(
      'dpdp_ledger_state_check',
      sql`${table.state} in ('Active', 'Quarantined', 'Purged')`,
    ),
    check(
      'dpdp_ledger_request_type_check',
      sql`${table.requestType} in ('Notice Issued', 'Erasure (Sec 12)', 'Opt-Out Sync', 'DSR Access')`,
    ),
    check('dpdp_ledger_suppressed_hash_count_check', sql`${table.suppressedHashCount} >= 0`),
    check(
      'dpdp_ledger_purged_state_check',
      sql`${table.state} <> 'Purged' OR ${table.purgedAt} IS NOT NULL`,
    ),
  ],
);

export type DpdpLedgerRecord = typeof dpdpLedger.$inferSelect;
export type NewDpdpLedgerRecord = typeof dpdpLedger.$inferInsert;
