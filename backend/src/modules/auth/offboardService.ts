import type { PoolClient } from 'pg';
import { ProblemError } from '../../lib/errors.js';
import type { UserRole } from '../../types/identity.js';
import { appendAuditEntry } from '../audit/auditService.js';

export interface OffboardUserInput {
  tenantId: string;
  targetUserId: string;
  reassignToUserId: string;
  actorUserId: string;
  actorName: string;
  actorRole: UserRole;
  workstationId: string;
}

export interface OffboardUserResult {
  userId: string;
  reassignedToUserId: string;
  revokedSessions: number;
  revokedDevices: number;
  reassignedLeads: number;
}

export async function offboardUser(
  client: PoolClient,
  input: OffboardUserInput,
): Promise<OffboardUserResult> {
  if (input.targetUserId === input.reassignToUserId) {
    throw new ProblemError(
      400,
      'invalid-reassignment',
      'Cannot reassign active leads to the user being offboarded.',
    );
  }

  const targetResult = await client.query<{ id: string; name: string; is_active: boolean }>(
    `SELECT id, name, is_active FROM users WHERE tenant_id = $1 AND id = $2 LIMIT 1`,
    [input.tenantId, input.targetUserId],
  );
  const target = targetResult.rows[0];
  if (target === undefined) {
    throw new ProblemError(404, 'not-found', 'User to offboard was not found.');
  }

  const replacementResult = await client.query<{ id: string; name: string; is_active: boolean }>(
    `SELECT id, name, is_active FROM users WHERE tenant_id = $1 AND id = $2 AND is_active = true LIMIT 1`,
    [input.tenantId, input.reassignToUserId],
  );
  if (replacementResult.rows[0] === undefined) {
    throw new ProblemError(404, 'not-found', 'Active replacement owner was not found.');
  }

  await client.query(
    `UPDATE users SET is_active = false, updated_at = now() WHERE tenant_id = $1 AND id = $2`,
    [input.tenantId, input.targetUserId],
  );
  const sessions = await client.query(
    `UPDATE sessions SET revoked_at = now() WHERE tenant_id = $1 AND user_id = $2 AND revoked_at IS NULL`,
    [input.tenantId, input.targetUserId],
  );
  const devices = await client.query(
    `UPDATE devices SET status = 'revoked', updated_at = now() WHERE tenant_id = $1 AND user_id = $2 AND status = 'active'`,
    [input.tenantId, input.targetUserId],
  );
  const leads = await client.query(
    `UPDATE leads
        SET owner_id = $3,
            version = version + 1,
            updated_at = now()
      WHERE tenant_id = $1
        AND owner_id = $2
        AND lifecycle_state = 'active'
        AND stage NOT IN ('enrolled', 'lost')`,
    [input.tenantId, input.targetUserId, input.reassignToUserId],
  );

  const revokedSessions = sessions.rowCount ?? 0;
  const revokedDevices = devices.rowCount ?? 0;
  const reassignedLeads = leads.rowCount ?? 0;

  await appendAuditEntry(client, {
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    workstationId: input.workstationId,
    action: 'SESSION_FROZEN',
    leadToken: null,
    summary: `Offboarded ${target.name}: revoked ${revokedSessions} session(s), ${revokedDevices} device(s), reassigned ${reassignedLeads} active lead(s).`,
    severity: 'critical',
  });

  return {
    userId: input.targetUserId,
    reassignedToUserId: input.reassignToUserId,
    revokedSessions,
    revokedDevices,
    reassignedLeads,
  };
}
