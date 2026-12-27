import { sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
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

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    code: text('code').notNull(),
    name: text('name').notNull(),
    role: text('role').notNull(),
    pod: text('pod'),
    workstationLabel: text('workstation_label'),
    isActive: boolean('is_active').notNull().default(true),
    buddyUserId: uuid('buddy_user_id').references((): AnyPgColumn => users.id, {
      onDelete: 'set null',
    }),
    capacityCap: integer('capacity_cap').notNull().default(60),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('users_tenant_code_unique').on(table.tenantId, table.code),
    index('idx_users_tenant_role').on(table.tenantId, table.role),
    check(
      'users_role_check',
      sql`${table.role} in ('counsellor', 'team_lead', 'manager', 'dpo')`,
    ),
    check('users_capacity_cap_check', sql`${table.capacityCap} > 0`),
  ],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
