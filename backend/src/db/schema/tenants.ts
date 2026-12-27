import { sql } from 'drizzle-orm';
import { boolean, check, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

export const tenants = pgTable(
  'tenants',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    region: text('region').notNull().default('ap-southeast-1'),
    officeIpCidrs: text('office_ip_cidrs')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    callingWindowStart: text('calling_window_start').notNull().default('09:00'),
    callingWindowEnd: text('calling_window_end').notNull().default('21:00'),
    slaConfig: jsonb('sla_config')
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{}'::jsonb`),
    isDemoData: boolean('is_demo_data').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    check(
      'tenants_calling_window_start_check',
      sql`${table.callingWindowStart} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`,
    ),
    check(
      'tenants_calling_window_end_check',
      sql`${table.callingWindowEnd} ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'`,
    ),
  ],
);

export type Tenant = typeof tenants.$inferSelect;
export type NewTenant = typeof tenants.$inferInsert;
