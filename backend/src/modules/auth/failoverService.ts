import type { PoolClient } from 'pg';
import { ProblemError } from '../../lib/errors.js';
import type { UserRole } from '../../types/identity.js';
import { appendAuditEntry } from '../audit/auditService.js';

export const FAILOVER_DURATION_MS = 4 * 60 * 60 * 1000;

export async function hasActiveFailoverPass(
  client: PoolClient,
  tenantId: string,
  userId: string,
  now: Date = new Date(),
): Promise<boolean> {
  const result = await client.query(
    `SELECT 1
       FROM failover_passes
      WHERE tenant_id = $1
        AND beneficiary_user_id = $2
        AND status = 'approved'
        AND expires_at > $3
      LIMIT 1`,
    [tenantId, userId, now],
  );
  return (result.rowCount ?? result.rows.length) > 0;
}

export interface RequestFailoverInput {
  tenantId: string;
  beneficiaryUserId: string;
  requesterUserId: string;
  actorName: string;
  actorRole: UserRole;
  workstationId: string;
  reason: string;
  now?: Date;
}

export async function requestFailoverPass(
  client: PoolClient,
  input: RequestFailoverInput,
): Promise<{ id: string; status: 'requested' }> {
  const reason = input.reason.trim();
  if (reason.length < 5) {
    throw new ProblemError(422, 'validation-error', 'Failover reason must be at least 5 characters.');
  }

  const inserted = await client.query<{ id: string; status: 'requested' }>(
    `INSERT INTO failover_passes (tenant_id, beneficiary_user_id, requester_user_id, status, reason)
     VALUES ($1, $2, $3, 'requested', $4)
     RETURNING id, status`,
    [input.tenantId, input.beneficiaryUserId, input.requesterUserId, reason],
  );
  const row = inserted.rows[0];
  if (row === undefined) {
    throw new Error('Failed to create failover pass request');
  }

  await appendAuditEntry(client, {
    tenantId: input.tenantId,
    actorUserId: input.requesterUserId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    workstationId: input.workstationId,
    action: 'FAILOVER_REQUESTED',
    leadToken: null,
    summary: `Requested 4h Emergency Failover Pass (${row.id}).`,
    severity: 'warn',
    occurredAt: input.now,
  });

  return row;
}

export interface ApproveFailoverInput {
  tenantId: string;
  passId: string;
  approverUserId: string;
  actorName: string;
  actorRole: UserRole;
  workstationId: string;
  now?: Date;
}

export async function approveFailoverPass(
  client: PoolClient,
  input: ApproveFailoverInput,
): Promise<{ id: string; status: 'approved'; startsAt: Date; expiresAt: Date }> {
  const result = await client.query<{
    id: string;
    beneficiary_user_id: string;
    requester_user_id: string;
    status: string;
  }>(
    `SELECT id, beneficiary_user_id, requester_user_id, status
       FROM failover_passes
      WHERE tenant_id = $1 AND id = $2
      LIMIT 1`,
    [input.tenantId, input.passId],
  );
  const pass = result.rows[0];
  if (pass === undefined) {
    throw new ProblemError(404, 'not-found', 'Failover pass not found.');
  }
  if (pass.status !== 'requested') {
    throw new ProblemError(409, 'conflict', `Failover pass cannot be approved from state "${pass.status}".`);
  }
  if (pass.requester_user_id === input.approverUserId) {
    throw new ProblemError(
      403,
      'dual-control-required',
      'Requester cannot self-approve an Emergency Failover Pass.',
    );
  }

  const startsAt = input.now ?? new Date();
  const expiresAt = new Date(startsAt.getTime() + FAILOVER_DURATION_MS);

  await client.query(
    `UPDATE failover_passes
        SET status = 'approved',
            approver_user_id = $3,
            starts_at = $4,
            expires_at = $5,
            updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [input.tenantId, input.passId, input.approverUserId, startsAt, expiresAt],
  );

  await appendAuditEntry(client, {
    tenantId: input.tenantId,
    actorUserId: input.approverUserId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    workstationId: input.workstationId,
    action: 'FAILOVER_APPROVED',
    leadToken: null,
    summary: `Approved 4h Emergency Failover Pass (${input.passId}) until ${expiresAt.toISOString()}.`,
    severity: 'warn',
    occurredAt: startsAt,
  });

  return { id: input.passId, status: 'approved', startsAt, expiresAt };
}

export interface EndFailoverInput {
  tenantId: string;
  passId: string;
  actorUserId: string;
  actorName: string;
  actorRole: UserRole;
  workstationId: string;
  now?: Date;
}

export async function endFailoverPass(
  client: PoolClient,
  input: EndFailoverInput,
): Promise<{ id: string; status: 'ended'; endedAt: Date }> {
  const endedAt = input.now ?? new Date();
  const updated = await client.query<{ id: string }>(
    `UPDATE failover_passes
        SET status = 'ended',
            ended_at = $3,
            updated_at = now()
      WHERE tenant_id = $1 AND id = $2 AND status IN ('requested', 'approved')
      RETURNING id`,
    [input.tenantId, input.passId, endedAt],
  );
  if ((updated.rowCount ?? updated.rows.length) === 0) {
    throw new ProblemError(404, 'not-found', 'Active failover pass not found.');
  }

  await appendAuditEntry(client, {
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    workstationId: input.workstationId,
    action: 'FAILOVER_ENDED',
    leadToken: null,
    summary: `Ended Emergency Failover Pass (${input.passId}).`,
    severity: 'info',
    occurredAt: endedAt,
  });

  return { id: input.passId, status: 'ended', endedAt };
}
