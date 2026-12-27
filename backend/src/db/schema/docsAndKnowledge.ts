import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { leads } from './leads.js';
import { tenants } from './tenants.js';

export const docChecklist = pgTable(
  'doc_checklist',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    status: text('status').notNull(),
    uploadedAt: timestamp('uploaded_at', { withTimezone: true, mode: 'date' }),
    previewNote: text('preview_note').notNull(),
    storageKey: text('storage_key'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('doc_checklist_tenant_lead_label_unique').on(
      table.tenantId,
      table.leadId,
      table.label,
    ),
    check(
      'doc_checklist_status_check',
      sql`${table.status} in ('verified', 'pending', 'missing')`,
    ),
  ],
);

export const knowledgeSnippets = pgTable(
  'knowledge_snippets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    programme: text('programme').notNull(),
    body: text('body').notNull(),
    sourceLabel: text('source_label').notNull(),
    lastVerified: date('last_verified', { mode: 'string' }).notNull(),
    verifiedByHuman: boolean('verified_by_human').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('knowledge_snippets_tenant_title_unique').on(table.tenantId, table.title),
    index('idx_knowledge_snippets_tenant_programme').on(table.tenantId, table.programme),
  ],
);

export type DocChecklistRecord = typeof docChecklist.$inferSelect;
export type NewDocChecklistRecord = typeof docChecklist.$inferInsert;
export type KnowledgeSnippetRecord = typeof knowledgeSnippets.$inferSelect;
export type NewKnowledgeSnippetRecord = typeof knowledgeSnippets.$inferInsert;
