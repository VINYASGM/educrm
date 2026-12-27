import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { leads } from './leads.js';
import { tenants } from './tenants.js';
import { users } from './users.js';

export const calendarSlots = pgTable(
  'calendar_slots',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    ownerId: uuid('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    type: text('type').notNull(),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true, mode: 'date' }).notNull(),
    status: text('status').notNull().default('upcoming'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_calendar_slots_tenant_scheduled_for').on(table.tenantId, table.scheduledFor),
    index('idx_calendar_slots_tenant_owner').on(table.tenantId, table.ownerId),
    index('idx_calendar_slots_tenant_lead').on(table.tenantId, table.leadId),
    check(
      'calendar_slots_type_check',
      sql`${table.type} in ('callback', 'video_demo', 'walk_in')`,
    ),
    check(
      'calendar_slots_status_check',
      sql`${table.status} in ('upcoming', 'completed', 'missed')`,
    ),
  ],
);

export type CalendarSlotRecord = typeof calendarSlots.$inferSelect;
export type NewCalendarSlotRecord = typeof calendarSlots.$inferInsert;
