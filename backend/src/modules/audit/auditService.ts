import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { ProblemError } from '../../lib/errors.js';
import { canonicalizeJson } from '../../lib/idempotency.js';
import type { AuditAction } from '../../types/domain.js';
import type { UserRole } from '../../types/identity.js';

export const GENESIS_AUDIT_HASH = '0'.repeat(64);

export type AuditSeverity = 'info' | 'warn' | 'critical';

export interface AuditHashPayload {
  tenantId: string;
  seq: number;
  actorUserId: string | null;
  actorName: string;
  actorRole: UserRole;
  workstationId: string;
  action: AuditAction;
  leadToken: string | null;
  summary: string;
  severity: AuditSeverity;
  occurredAt: Date;
}

export interface AuditChainRow extends AuditHashPayload {
  id: string;
  prevHash: string;
  entryHash: string;
}

export interface AuditWriteInput {
  tenantId: string;
  actorUserId: string | null;
  actorName: string;
  actorRole: UserRole;
  workstationId: string;
  action: AuditAction;
  leadToken: string | null;
  summary: string;
  severity: AuditSeverity;
  occurredAt?: Date;
}

export interface AuditVerificationResult {
  valid: boolean;
  checkedCount: number;
  brokenAtSeq?: number;
  reason?: 'sequence_gap' | 'prev_hash_mismatch' | 'entry_hash_mismatch';
}

export function computeAuditEntryHash(prevHash: string, entry: AuditHashPayload): string {
  const payload = canonicalizeJson({
    tenantId: entry.tenantId,
    seq: entry.seq,
    actorUserId: entry.actorUserId,
    actorName: entry.actorName,
    actorRole: entry.actorRole,
    workstationId: entry.workstationId,
    action: entry.action,
    leadToken: entry.leadToken,
    summary: entry.summary,
    severity: entry.severity,
    occurredAt: entry.occurredAt.toISOString(),
  });
  return createHash('sha256').update(`${prevHash}:${payload}`, 'utf8').digest('hex');
}

export function verifyAuditChain(rows: readonly AuditChainRow[]): AuditVerificationResult {
  let expectedSeq = 1;
  let expectedPrevHash = GENESIS_AUDIT_HASH;

  for (const row of rows) {
    if (row.seq !== expectedSeq) {
      return {
        valid: false,
        checkedCount: expectedSeq - 1,
        brokenAtSeq: row.seq,
        reason: 'sequence_gap',
      };
    }
    if (row.prevHash !== expectedPrevHash) {
      return {
        valid: false,
        checkedCount: expectedSeq - 1,
        brokenAtSeq: row.seq,
        reason: 'prev_hash_mismatch',
      };
    }
    const expectedEntryHash = computeAuditEntryHash(row.prevHash, row);
    if (row.entryHash !== expectedEntryHash) {
      return {
        valid: false,
        checkedCount: expectedSeq - 1,
        brokenAtSeq: row.seq,
        reason: 'entry_hash_mismatch',
      };
    }
    expectedSeq += 1;
    expectedPrevHash = row.entryHash;
  }

  return { valid: true, checkedCount: rows.length };
}

export async function appendAuditEntry(
  client: PoolClient,
  input: AuditWriteInput,
): Promise<AuditChainRow> {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `educrm:audit:${input.tenantId}`,
  ]);

  const latest = await client.query<{ seq: number; entry_hash: string }>(
    `SELECT seq, entry_hash
       FROM audit_log
      WHERE tenant_id = $1
      ORDER BY seq DESC
      LIMIT 1`,
    [input.tenantId],
  );
  const head = latest.rows[0];
  const seq = head !== undefined ? head.seq + 1 : 1;
  const prevHash = head !== undefined ? head.entry_hash : GENESIS_AUDIT_HASH;
  const occurredAt = input.occurredAt ?? new Date();

  const payload: AuditHashPayload = {
    tenantId: input.tenantId,
    seq,
    actorUserId: input.actorUserId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    workstationId: input.workstationId,
    action: input.action,
    leadToken: input.leadToken,
    summary: input.summary,
    severity: input.severity,
    occurredAt,
  };
  const entryHash = computeAuditEntryHash(prevHash, payload);

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO audit_log (
       tenant_id, seq, actor_user_id, actor_name, actor_role, workstation_id,
       action, lead_token, summary, severity, prev_hash, entry_hash, occurred_at
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING id`,
    [
      payload.tenantId,
      payload.seq,
      payload.actorUserId,
      payload.actorName,
      payload.actorRole,
      payload.workstationId,
      payload.action,
      payload.leadToken,
      payload.summary,
      payload.severity,
      prevHash,
      entryHash,
      payload.occurredAt,
    ],
  );
  const id = inserted.rows[0]?.id;
  if (id === undefined) {
    throw new Error('Audit log insert did not return an id');
  }

  return { id, ...payload, prevHash, entryHash };
}

export async function withFailClosedAudit<T>(
  client: PoolClient,
  input: AuditWriteInput,
  work: () => Promise<T>,
): Promise<T> {
  try {
    await appendAuditEntry(client, input);
  } catch {
    throw new ProblemError(
      503,
      'audit-unavailable',
      'Audit trail is unavailable; sensitive action denied.',
    );
  }
  return work();
}
