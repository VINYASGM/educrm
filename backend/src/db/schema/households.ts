import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { leads } from './leads.js';
import { tenants } from './tenants.js';

export const households = pgTable(
  'households',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    memberToken: text('member_token').notNull(),
    memberName: text('member_name').notNull(),
    relation: text('relation').notNull(),
    maskedPhone: text('masked_phone').notNull(),
    programme: text('programme').notNull(),
    stage: text('stage').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('households_tenant_lead_member_unique').on(
      table.tenantId,
      table.leadId,
      table.memberToken,
    ),
    check(
      'households_relation_check',
      sql`${table.relation} in ('Student', 'Parent / Guardian', 'Sibling')`,
    ),
    check(
      'households_stage_check',
      sql`${table.stage} in ('new', 'contacted', 'counselling_done', 'shortlisted', 'application_started', 'docs_verified', 'fee_applied', 'enrolled', 'lost')`,
    ),
  ],
);

export type HouseholdMemberRecord = typeof households.$inferSelect;
export type NewHouseholdMemberRecord = typeof households.$inferInsert;
