import type { PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import {
  appendAuditEntry,
  computeAuditEntryHash,
  GENESIS_AUDIT_HASH,
  verifyAuditChain,
  withFailClosedAudit,
  type AuditChainRow,
} from '../src/modules/audit/auditService.js';
import { ProblemError } from '../src/lib/errors.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

function buildValidChain(count: number): AuditChainRow[] {
  const rows: AuditChainRow[] = [];
  let prevHash = GENESIS_AUDIT_HASH;
  for (let i = 1; i <= count; i += 1) {
    const occurredAt = new Date(Date.UTC(2026, 11, 26, 12, i, 0));
    const base = {
      tenantId: TENANT_ID,
      seq: i,
      actorUserId: USER_ID,
      actorName: 'Riya Sharma',
      actorRole: 'counsellor' as const,
      workstationId: 'BLR-DESK-14',
      action: 'LEAD_OPENED' as const,
      leadToken: `tok_lead_${i}`,
      summary: `Opened lead ${i}`,
      severity: 'info' as const,
      occurredAt,
    };
    const entryHash = computeAuditEntryHash(prevHash, base);
    rows.push({
      id: `00000000-0000-4000-8000-00000000000${i}`,
      ...base,
      prevHash,
      entryHash,
    });
    prevHash = entryHash;
  }
  return rows;
}

describe('audit hash chain', () => {
  it('verifies an empty chain and a valid multi-entry chain', () => {
    expect(verifyAuditChain([])).toEqual({ valid: true, checkedCount: 0 });

    const chain = buildValidChain(3);
    expect(verifyAuditChain(chain)).toEqual({ valid: true, checkedCount: 3 });
  });

  it('detects tampered summary, broken prevHash, non-genesis start, and sequence gap', () => {
    const chain = buildValidChain(3);

    const tamperedSummary = chain.map((row, idx) =>
      idx === 1 ? { ...row, summary: 'Tampered summary' } : row,
    );
    expect(verifyAuditChain(tamperedSummary)).toMatchObject({
      valid: false,
      brokenAtSeq: 2,
      reason: 'entry_hash_mismatch',
    });

    const brokenPrev = chain.map((row, idx) =>
      idx === 2 ? { ...row, prevHash: 'f'.repeat(64) } : row,
    );
    expect(verifyAuditChain(brokenPrev)).toMatchObject({
      valid: false,
      brokenAtSeq: 3,
      reason: 'prev_hash_mismatch',
    });

    const badGenesis = chain.map((row, idx) =>
      idx === 0 ? { ...row, prevHash: 'a'.repeat(64) } : row,
    );
    expect(verifyAuditChain(badGenesis)).toMatchObject({
      valid: false,
      brokenAtSeq: 1,
      reason: 'prev_hash_mismatch',
    });

    const seqGap = [chain[0] as AuditChainRow, chain[2] as AuditChainRow];
    expect(verifyAuditChain(seqGap)).toMatchObject({
      valid: false,
      brokenAtSeq: 3,
      reason: 'sequence_gap',
    });
  });

  it('acquires a per-tenant advisory lock and chains new entries from the latest row', async () => {
    const existing = buildValidChain(1)[0] as AuditChainRow;
    const insertedAt = new Date('2026-12-26T12:10:00.000Z');
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    const client = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        queries.push({ sql, params });
        if (sql.includes('pg_advisory_xact_lock')) {
          return { rows: [], rowCount: 0 };
        }
        if (sql.includes('SELECT seq, entry_hash')) {
          return { rows: [{ seq: existing.seq, entry_hash: existing.entryHash }], rowCount: 1 };
        }
        if (sql.startsWith('INSERT INTO audit_log')) {
          return { rows: [{ id: 'new-audit-id' }], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }),
    } as unknown as PoolClient;

    const record = await appendAuditEntry(client, {
      tenantId: TENANT_ID,
      actorUserId: USER_ID,
      actorName: 'Riya Sharma',
      actorRole: 'counsellor',
      workstationId: 'BLR-DESK-14',
      action: 'EXPORT_DENIED',
      leadToken: null,
      summary: 'Bulk export blocked.',
      severity: 'warn',
      occurredAt: insertedAt,
    });

    expect(queries[0]?.sql).toContain('pg_advisory_xact_lock');
    expect(queries[1]?.sql).toContain('SELECT seq, entry_hash');
    expect(record.seq).toBe(2);
    expect(record.prevHash).toBe(existing.entryHash);
    expect(record.entryHash).toBe(
      computeAuditEntryHash(existing.entryHash, {
        tenantId: TENANT_ID,
        seq: 2,
        actorUserId: USER_ID,
        actorName: 'Riya Sharma',
        actorRole: 'counsellor',
        workstationId: 'BLR-DESK-14',
        action: 'EXPORT_DENIED',
        leadToken: null,
        summary: 'Bulk export blocked.',
        severity: 'warn',
        occurredAt: insertedAt,
      }),
    );
  });

  it('fails closed (503) and does not execute sensitive work if audit append fails', async () => {
    const client = {
      query: vi.fn(async () => {
        throw new Error('disk full');
      }),
    } as unknown as PoolClient;
    const sensitiveWork = vi.fn(async () => 'secret-audio-bytes');

    const caught = await withFailClosedAudit(
      client,
      {
        tenantId: TENANT_ID,
        actorUserId: USER_ID,
        actorName: 'Riya Sharma',
        actorRole: 'counsellor',
        workstationId: 'BLR-DESK-14',
        action: 'AUDIO_PLAYED',
        leadToken: 'tok_8f2a9c',
        summary: 'Played call recording.',
        severity: 'info',
      },
      sensitiveWork,
    ).catch((err: unknown) => err);

    expect(caught).toBeInstanceOf(ProblemError);
    expect((caught as ProblemError).status).toBe(503);
    expect((caught as ProblemError).code).toBe('audit-unavailable');
    expect(sensitiveWork).not.toHaveBeenCalled();
  });
});
