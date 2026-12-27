import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { tenants } from './tenants.js';
import { users } from './users.js';

export const leads = pgTable(
  'leads',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    token: text('token').notNull(),
    displayName: text('display_name').notNull(),
    programme: text('programme').notNull(),
    campus: text('campus').notNull(),
    language: text('language').notNull(),
    source: text('source').notNull(),
    stage: text('stage').notNull(),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    maskedPhone: text('masked_phone').notNull(),
    maskedEmail: text('masked_email').notNull(),
    maskedGovtId: text('masked_govt_id'),
    phoneLast4Hint: text('phone_last4_hint').notNull(),
    hasAlternateContact: boolean('has_alternate_contact').notNull().default(false),
    alternateCount: integer('alternate_count').notNull().default(0),
    lastChannel: text('last_channel').notNull(),
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true, mode: 'date' }).notNull(),
    slaDueAt: timestamp('sla_due_at', { withTimezone: true, mode: 'date' }),
    slaBreached: boolean('sla_breached').notNull().default(false),
    missedCall: boolean('missed_call').notNull().default(false),
    waWindowExpiresAt: timestamp('wa_window_expires_at', { withTimezone: true, mode: 'date' }),
    nextFollowUpAt: timestamp('next_follow_up_at', { withTimezone: true, mode: 'date' }),
    lifecycleState: text('lifecycle_state').notNull().default('active'),
    version: integer('version').notNull().default(1),
    isDemoData: boolean('is_demo_data').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('leads_tenant_token_unique').on(table.tenantId, table.token),
    index('idx_leads_tenant_stage').on(table.tenantId, table.stage),
    index('idx_leads_tenant_owner').on(table.tenantId, table.ownerId),
    index('idx_leads_tenant_lifecycle').on(table.tenantId, table.lifecycleState),
    check(
      'leads_language_check',
      sql`${table.language} in ('English', 'Hindi', 'Kannada', 'Tamil', 'Hinglish')`,
    ),
    check(
      'leads_source_check',
      sql`${table.source} in ('Meta Ads', 'Google Ads', 'Shiksha', 'Collegedunia', 'Walk-In QR', 'Missed Call', 'Website Chat')`,
    ),
    check(
      'leads_stage_check',
      sql`${table.stage} in ('new', 'contacted', 'counselling_done', 'shortlisted', 'application_started', 'docs_verified', 'fee_applied', 'enrolled', 'lost')`,
    ),
    check(
      'leads_last_channel_check',
      sql`${table.lastChannel} in ('voice', 'whatsapp', 'sms', 'email', 'web_chat', 'video', 'walk_in')`,
    ),
    check(
      'leads_lifecycle_state_check',
      sql`${table.lifecycleState} in ('active', 'quarantined', 'purged')`,
    ),
    check('leads_phone_last4_hint_check', sql`${table.phoneLast4Hint} ~ '^[0-9]{4}$'`),
    check('leads_alternate_count_check', sql`${table.alternateCount} >= 0`),
    check('leads_version_check', sql`${table.version} >= 1`),
  ],
);

export type Lead = typeof leads.$inferSelect;
export type NewLead = typeof leads.$inferInsert;
