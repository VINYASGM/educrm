import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { leads } from './leads.js';
import { tenants } from './tenants.js';

export const channelEvents = pgTable(
  'channel_events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull(),
    direction: text('direction').notNull(),
    author: text('author').notNull(),
    body: text('body').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    durationSec: integer('duration_sec'),
    waStatus: text('wa_status'),
    templateName: text('template_name'),
    meta: text('meta'),
    mediaKey: text('media_key'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_channel_events_tenant_lead_occurred').on(
      table.tenantId,
      table.leadId,
      table.occurredAt,
    ),
    index('idx_channel_events_tenant_channel').on(table.tenantId, table.channel),
    check(
      'channel_events_channel_check',
      sql`${table.channel} in ('voice', 'whatsapp', 'sms', 'email', 'web_chat', 'video', 'walk_in', 'internal_note', 'system')`,
    ),
    check(
      'channel_events_direction_check',
      sql`${table.direction} in ('inbound', 'outbound', 'internal', 'system')`,
    ),
    check(
      'channel_events_duration_sec_check',
      sql`${table.durationSec} IS NULL OR ${table.durationSec} >= 0`,
    ),
    check(
      'channel_events_wa_status_check',
      sql`${table.waStatus} IS NULL OR ${table.waStatus} in ('sent', 'delivered', 'read')`,
    ),
  ],
);

export type ChannelEventRecord = typeof channelEvents.$inferSelect;
export type NewChannelEventRecord = typeof channelEvents.$inferInsert;
