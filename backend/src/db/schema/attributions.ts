import { sql } from 'drizzle-orm';
import { check, index, numeric, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { leads } from './leads.js';
import { tenants } from './tenants.js';

export const leadAttributions = pgTable(
  'lead_attributions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    source: text('source').notNull(),
    campaign: text('campaign'),
    medium: text('medium'),
    spendInr: numeric('spend_inr', { precision: 12, scale: 2 }).notNull().default('0'),
    capturedAt: timestamp('captured_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index('idx_lead_attributions_tenant_lead').on(table.tenantId, table.leadId),
    index('idx_lead_attributions_tenant_source').on(table.tenantId, table.source),
    check(
      'lead_attributions_source_check',
      sql`${table.source} in ('Meta Ads', 'Google Ads', 'Shiksha', 'Collegedunia', 'Walk-In QR', 'Missed Call', 'Website Chat')`,
    ),
    check('lead_attributions_spend_inr_check', sql`${table.spendInr} >= 0`),
  ],
);

export type LeadAttribution = typeof leadAttributions.$inferSelect;
export type NewLeadAttribution = typeof leadAttributions.$inferInsert;
