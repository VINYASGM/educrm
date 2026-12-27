import type { PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import {
  approveFailoverPass,
  endFailoverPass,
  FAILOVER_DURATION_MS,
  requestFailoverPass,
} from '../src/modules/auth/failoverService.js';
import { offboardUser } from '../src/modules/auth/offboardService.js';
import { ProblemError } from '../src/lib/errors.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TARGET_USER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const APPROVER_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const PASS_ID = '77777777-7777-4777-8777-777777777777';

function auditMockHandler(sql: string) {
  if (sql.includes('pg_advisory_xact_lock')) return { rows: [], rowCount: 0 };
  if (sql.includes('SELECT seq, entry_hash')) return { rows: [], rowCount: 0 };
  if (sql.startsWith('INSERT INTO audit_log')) return { rows: [{ id: 'audit-1' }], rowCount: 1 };
  return undefined;
}

describe('failoverService', () => {
  it('requests a pass, blocks self-approval (dual control), approves for 4h, and ends cleanly', async () => {
    const now = new Date('2026-12-26T12:00:00.000Z');
    const client = {
      query: vi.fn(async (sql: string) => {
        const audit = auditMockHandler(sql);
        if (audit) return audit;
        if (sql.startsWith('INSERT INTO failover_passes')) {
          return { rows: [{ id: PASS_ID, status: 'requested' }], rowCount: 1 };
        }
        if (sql.includes('FROM failover_passes')) {
          return {
            rows: [
              {
                id: PASS_ID,
                beneficiary_user_id: USER_ID,
                requester_user_id: USER_ID,
                status: 'requested',
              },
            ],
            rowCount: 1,
          };
        }
        if (sql.includes('UPDATE failover_passes')) {
          return { rows: [{ id: PASS_ID }], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }),
    } as unknown as PoolClient;

    const requested = await requestFailoverPass(client, {
      tenantId: TENANT_ID,
      beneficiaryUserId: USER_ID,
      requesterUserId: USER_ID,
      actorName: 'Riya Sharma',
      actorRole: 'counsellor',
      workstationId: 'BLR-DESK-14',
      reason: 'Primary ISP fiber cut during admissions deadline',
      now,
    });
    expect(requested).toEqual({ id: PASS_ID, status: 'requested' });

    const selfApproveErr = await approveFailoverPass(client, {
      tenantId: TENANT_ID,
      passId: PASS_ID,
      approverUserId: USER_ID,
      actorName: 'Riya Sharma',
      actorRole: 'manager',
      workstationId: 'BLR-DESK-14',
      now,
    }).catch((e: unknown) => e);
    expect(selfApproveErr).toBeInstanceOf(ProblemError);
    expect((selfApproveErr as ProblemError).status).toBe(403);
    expect((selfApproveErr as ProblemError).code).toBe('dual-control-required');

    const approved = await approveFailoverPass(client, {
      tenantId: TENANT_ID,
      passId: PASS_ID,
      approverUserId: APPROVER_ID,
      actorName: 'Anjali Menon',
      actorRole: 'manager',
      workstationId: 'BLR-MGR-01',
      now,
    });
    expect(approved.status).toBe('approved');
    expect(approved.expiresAt.getTime() - approved.startsAt.getTime()).toBe(FAILOVER_DURATION_MS);
    expect(FAILOVER_DURATION_MS).toBe(4 * 60 * 60 * 1000);

    const ended = await endFailoverPass(client, {
      tenantId: TENANT_ID,
      passId: PASS_ID,
      actorUserId: APPROVER_ID,
      actorName: 'Anjali Menon',
      actorRole: 'manager',
      workstationId: 'BLR-MGR-01',
      now,
    });
    expect(ended).toEqual({ id: PASS_ID, status: 'ended', endedAt: now });
  });
});

describe('offboardService', () => {
  it('atomically deactivates user, revokes sessions/devices, reassigns active leads, and writes audit', async () => {
    const client = {
      query: vi.fn(async (sql: string) => {
        const norm = sql.replace(/\s+/g, ' ').trim();
        const audit = auditMockHandler(norm);
        if (audit) return audit;
        if (norm.includes('FROM users WHERE tenant_id = $1 AND id = $2 AND is_active = true')) {
          return { rows: [{ id: TARGET_USER_ID, name: 'Kavya Iyer', is_active: true }], rowCount: 1 };
        }
        if (norm.includes('FROM users WHERE tenant_id = $1 AND id = $2')) {
          return { rows: [{ id: USER_ID, name: 'Riya Sharma', is_active: true }], rowCount: 1 };
        }
        if (norm.includes('UPDATE users SET is_active = false')) {
          return { rows: [], rowCount: 1 };
        }
        if (norm.includes('UPDATE sessions SET revoked_at')) {
          return { rows: [], rowCount: 2 };
        }
        if (norm.includes("UPDATE devices SET status = 'revoked'")) {
          return { rows: [], rowCount: 1 };
        }
        if (norm.includes('UPDATE leads SET owner_id')) {
          return { rows: [], rowCount: 4 };
        }
        return { rows: [], rowCount: 0 };
      }),
    } as unknown as PoolClient;

    const result = await offboardUser(client, {
      tenantId: TENANT_ID,
      targetUserId: USER_ID,
      reassignToUserId: TARGET_USER_ID,
      actorUserId: APPROVER_ID,
      actorName: 'Anjali Menon',
      actorRole: 'manager',
      workstationId: 'BLR-MGR-01',
    });

    expect(result).toEqual({
      userId: USER_ID,
      reassignedToUserId: TARGET_USER_ID,
      revokedSessions: 2,
      revokedDevices: 1,
      reassignedLeads: 4,
    });
  });

  it('rejects self-reassignment during offboarding with 400', async () => {
    const client = { query: vi.fn() } as unknown as PoolClient;
    const err = await offboardUser(client, {
      tenantId: TENANT_ID,
      targetUserId: USER_ID,
      reassignToUserId: USER_ID,
      actorUserId: APPROVER_ID,
      actorName: 'Anjali Menon',
      actorRole: 'manager',
      workstationId: 'BLR-MGR-01',
    }).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ProblemError);
    expect((err as ProblemError).status).toBe(400);
    expect(client.query).not.toHaveBeenCalled();
  });

  it('rejects self-offboarding, last active manager offboarding, and DPO reassignment', async () => {
    const selfClient = { query: vi.fn() } as unknown as PoolClient;
    const selfErr = await offboardUser(selfClient, {
      tenantId: TENANT_ID,
      targetUserId: APPROVER_ID,
      reassignToUserId: TARGET_USER_ID,
      actorUserId: APPROVER_ID,
      actorName: 'Anjali Menon',
      actorRole: 'manager',
      workstationId: 'BLR-MGR-01',
    }).catch((e: unknown) => e);
    expect(selfErr).toBeInstanceOf(ProblemError);
    expect((selfErr as ProblemError).status).toBe(400);
    expect((selfErr as ProblemError).code).toBe('cannot-self-offboard');

    const lastMgrClient = {
      query: vi.fn(async (sql: string) => {
        const norm = sql.replace(/\s+/g, ' ').trim();
        if (norm.includes('SELECT COUNT(*)')) {
          return { rows: [{ count: '1' }], rowCount: 1 };
        }
        return { rows: [{ id: USER_ID, name: 'Other Mgr', role: 'manager', is_active: true }], rowCount: 1 };
      }),
    } as unknown as PoolClient;
    const lastMgrErr = await offboardUser(lastMgrClient, {
      tenantId: TENANT_ID,
      targetUserId: USER_ID,
      reassignToUserId: TARGET_USER_ID,
      actorUserId: APPROVER_ID,
      actorName: 'Anjali Menon',
      actorRole: 'manager',
      workstationId: 'BLR-MGR-01',
    }).catch((e: unknown) => e);
    expect(lastMgrErr).toBeInstanceOf(ProblemError);
    expect((lastMgrErr as ProblemError).status).toBe(409);
    expect((lastMgrErr as ProblemError).code).toBe('last-manager-protected');

    const dpoReplaceClient = {
      query: vi.fn(async (sql: string) => {
        const norm = sql.replace(/\s+/g, ' ').trim();
        if (norm.includes('is_active = true LIMIT 1')) {
          return { rows: [{ id: TARGET_USER_ID, name: 'Arjun Verma', role: 'dpo', is_active: true }], rowCount: 1 };
        }
        return { rows: [{ id: USER_ID, name: 'Riya Sharma', role: 'counsellor', is_active: true }], rowCount: 1 };
      }),
    } as unknown as PoolClient;
    const dpoErr = await offboardUser(dpoReplaceClient, {
      tenantId: TENANT_ID,
      targetUserId: USER_ID,
      reassignToUserId: TARGET_USER_ID,
      actorUserId: APPROVER_ID,
      actorName: 'Anjali Menon',
      actorRole: 'manager',
      workstationId: 'BLR-MGR-01',
    }).catch((e: unknown) => e);
    expect(dpoErr).toBeInstanceOf(ProblemError);
    expect((dpoErr as ProblemError).status).toBe(400);
    expect((dpoErr as ProblemError).code).toBe('invalid-reassignment-role');
  });
});
