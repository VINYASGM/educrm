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
import { leads } from './leads.js';
import { tenants } from './tenants.js';

export const piiVault = pgTable(
  'pii_vault',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'cascade' }),
    leadId: uuid('lead_id')
      .notNull()
      .references(() => leads.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    slot: text('slot').notNull().default('primary'),
    keyVersion: text('key_version').notNull().default('1'),
    ciphertext: text('ciphertext'),
    blindHash: text('blind_hash'),
    last4Hint: text('last4_hint'),
    purgedAt: timestamp('purged_at', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('pii_vault_tenant_lead_kind_slot_unique').on(
      table.tenantId,
      table.leadId,
      table.kind,
      table.slot,
    ),
    index('idx_pii_vault_tenant_blind_hash').on(table.tenantId, table.blindHash),
    check('pii_vault_kind_check', sql`${table.kind} in ('phone', 'email', 'govt_id')`),
    check(
      'pii_vault_slot_check',
      sql`${table.slot} = 'primary' OR ${table.slot} ~ '^alt_[0-9]+$'`,
    ),
    check('pii_vault_key_version_check', sql`${table.keyVersion} ~ '^[A-Za-z0-9_-]{1,16}$'`),
    check(
      'pii_vault_lifecycle_check',
      sql`(${table.purgedAt} IS NULL AND ${table.ciphertext} IS NOT NULL AND ${table.blindHash} IS NOT NULL) OR (${table.purgedAt} IS NOT NULL AND ${table.ciphertext} IS NULL)`,
    ),
  ],
);

export type PiiVaultRecord = typeof piiVault.$inferSelect;
export type NewPiiVaultRecord = typeof piiVault.$inferInsert;
