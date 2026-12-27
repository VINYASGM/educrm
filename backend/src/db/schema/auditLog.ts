import { sql } from 'drizzle-orm';
import {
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

export const auditLog = pgTable(
  'audit_log',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    tenantId: uuid('tenant_id')
      .notNull()
      .references(() => tenants.id, { onDelete: 'restrict' }),
    seq: integer('seq').notNull(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    actorName: text('actor_name').notNull(),
    actorRole: text('actor_role').notNull(),
    workstationId: text('workstation_id').notNull(),
    action: text('action').notNull(),
    leadToken: text('lead_token'),
    summary: text('summary').notNull(),
    severity: text('severity').notNull().default('info'),
    prevHash: text('prev_hash').notNull(),
    entryHash: text('entry_hash').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true, mode: 'date' })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex('audit_log_tenant_seq_unique').on(table.tenantId, table.seq),
    index('idx_audit_log_tenant_occurred_at').on(table.tenantId, table.occurredAt),
    check('audit_log_seq_check', sql`${table.seq} > 0`),
    check(
      'audit_log_actor_role_check',
      sql`${table.actorRole} in ('counsellor', 'team_lead', 'manager', 'dpo')`,
    ),
    check(
      'audit_log_action_check',
      sql`${table.action} in ('LEAD_OPENED', 'SEARCH_EXECUTED', 'CALL_STARTED', 'CALL_ENDED', 'DISPOSITION_SAVED', 'AUDIO_PLAYED', 'DOC_PREVIEWED', 'MESSAGE_SENT', 'INTERNAL_NOTE_ADDED', 'ALT_CONTACT_ADDED', 'STAGE_UPDATED', 'CONSENT_OPTOUT_SYNCED', 'EXPORT_DENIED', 'FAILOVER_REQUESTED', 'FAILOVER_APPROVED', 'FAILOVER_ENDED', 'SESSION_FROZEN', 'WALKIN_CAPTURED', 'ROLE_SWITCHED', 'DEVICE_ENROLLED', 'LOGIN_SUCCEEDED', 'LOGIN_DENIED')`,
    ),
    check('audit_log_severity_check', sql`${table.severity} in ('info', 'warn', 'critical')`),
    check('audit_log_prev_hash_check', sql`${table.prevHash} ~ '^[0-9a-f]{64}$'`),
    check('audit_log_entry_hash_check', sql`${table.entryHash} ~ '^[0-9a-f]{64}$'`),
  ],
);

export type AuditLogRecord = typeof auditLog.$inferSelect;
export type NewAuditLogRecord = typeof auditLog.$inferInsert;
