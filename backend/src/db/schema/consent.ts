import { sql } from 'drizzle-orm';
import { boolean, check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { leads } from './leads.js';
import { tenants } from './tenants.js';

export const consentRecords = pgTable(
  'consent_records',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    enquiry: boolean('enquiry').notNull().default(false),
    promo: boolean('promo').notNull().default(false),
    recording: boolean('recording').notNull().default(false),
    isMinor: boolean('is_minor').notNull().default(false),
    optedOut: boolean('opted_out').notNull().default(false),
    noticeVersion: text('notice_version').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('idx_consent_records_tenant_lead').on(table.tenantId, table.leadId, table.recordedAt),
    check(
      'consent_records_notice_version_check',
      sql`length(btrim(${table.noticeVersion})) > 0`,
    ),
  ],
);

export type ConsentRecord = typeof consentRecords.$inferSelect;
export type NewConsentRecord = typeof consentRecords.$inferInsert;
