import { sql } from 'drizzle-orm';
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { tenants } from './tenants.js';

export const waTemplates = pgTable(
  'wa_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    category: text('category').notNull(),
    body: text('body').notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('wa_templates_tenant_name_unique').on(table.tenantId, table.name),
    index('idx_wa_templates_tenant_last_used').on(table.tenantId, table.lastUsedAt),
    check(
      'wa_templates_category_check',
      sql`${table.category} in ('Utility', 'Marketing', 'Authentication')`,
    ),
  ],
);

export const dltTemplates = pgTable(
  'dlt_templates',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    header: text('header').notNull(),
    label: text('label').notNull(),
    body: text('body').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('dlt_templates_tenant_header_label_unique').on(
      table.tenantId,
      table.header,
      table.label,
    ),
  ],
);

export type WaTemplateRecord = typeof waTemplates.$inferSelect;
export type NewWaTemplateRecord = typeof waTemplates.$inferInsert;
export type DltTemplateRecord = typeof dltTemplates.$inferSelect;
export type NewDltTemplateRecord = typeof dltTemplates.$inferInsert;
