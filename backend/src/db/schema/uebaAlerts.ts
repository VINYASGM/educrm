import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { sessions } from './sessions.js';
import { tenants } from './tenants.js';
import { users } from './users.js';

export const uebaAlerts = pgTable(
  'ueba_alerts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorName: text('actor_name').notNull(),
    workstationId: text('workstation_id').notNull(),
    reason: text('reason').notNull(),
    viewRate: text('view_rate').notNull(),
    detectedAt: timestamp('detected_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
    status: text('status').notNull().default('open'),
    frozenSessionId: uuid('frozen_session_id').references(() => sessions.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    index('idx_ueba_alerts_tenant_status').on(table.tenantId, table.status),
    check(
      'ueba_alerts_status_check',
      sql`${table.status} in ('open', 'frozen', 'dismissed')`,
    ),
  ],
);

export type UebaAlertRecord = typeof uebaAlerts.$inferSelect;
export type NewUebaAlertRecord = typeof uebaAlerts.$inferInsert;
