import type { PoolClient } from 'pg';
import { ProblemError } from '../../lib/errors.js';
import type { UserRole } from '../../types/identity.js';
import { appendAuditEntry } from './auditService.js';

export const DEFAULT_UEBA_WINDOW_MINUTES = 5;
export const DEFAULT_UEBA_VIEW_THRESHOLD = 25;

export interface ViewVelocityInput {
  distinctLeadViews: number;
  windowMinutes?: number;
  threshold?: number;
}

export interface ViewVelocityEvaluation {
  flagged: boolean;
  viewRate: string;
  reason?: string;
}

export function evaluateViewVelocity(input: ViewVelocityInput): ViewVelocityEvaluation {
  const windowMinutes = input.windowMinutes ?? DEFAULT_UEBA_WINDOW_MINUTES;
  const threshold = input.threshold ?? DEFAULT_UEBA_VIEW_THRESHOLD;
  const viewRate = `${input.distinctLeadViews} views / ${windowMinutes} min`;

  if (input.distinctLeadViews >= threshold) {
    return {
      flagged: true,
      viewRate,
      reason: `Opened ${input.distinctLeadViews} distinct lead profiles in ${windowMinutes} minutes (threshold: ${threshold} / ${windowMinutes} min).`,
    };
  }
  return { flagged: false, viewRate };
}

export interface FreezeSessionInput {
  tenantId: string;
  alertId: string;
  actorUserId: string;
  actorName: string;
  actorRole: UserRole;
  workstationId: string;
}

export interface FreezeSessionResult {
  alertId: string;
  status: 'frozen';
  revokedSessions: number;
  frozenSessionId: string | null;
}

export async function freezeSessionFromAlert(
  client: PoolClient,
  input: FreezeSessionInput,
): Promise<FreezeSessionResult> {
  const alertResult = await client.query<{
    id: string;
    actor_user_id: string | null;
    actor_name: string;
    workstation_id: string;
    status: string;
  }>(
    `SELECT id, actor_user_id, actor_name, workstation_id, status
       FROM ueba_alerts
      WHERE tenant_id = $1 AND id = $2
      LIMIT 1`,
    [input.tenantId, input.alertId],
  );
  const alert = alertResult.rows[0];
  if (alert === undefined) {
    throw new ProblemError(404, 'not-found', 'UEBA alert not found.');
  }

  let revokedSessions = 0;
  let frozenSessionId: string | null = null;
  if (alert.actor_user_id !== null) {
    const sessionResult = await client.query<{ id: string }>(
      `UPDATE sessions
          SET revoked_at = now()
        WHERE tenant_id = $1 AND user_id = $2 AND revoked_at IS NULL
        RETURNING id`,
      [input.tenantId, alert.actor_user_id],
    );
    revokedSessions = sessionResult.rowCount ?? sessionResult.rows.length;
    frozenSessionId = sessionResult.rows[0]?.id ?? null;
  }

  await client.query(
    `UPDATE ueba_alerts
        SET status = 'frozen',
            frozen_session_id = $3,
            updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [input.tenantId, input.alertId, frozenSessionId],
  );

  await appendAuditEntry(client, {
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    actorName: input.actorName,
    actorRole: input.actorRole,
    workstationId: input.workstationId,
    action: 'SESSION_FROZEN',
    leadToken: null,
    summary: `Froze ${revokedSessions} session(s) for ${alert.actor_name} (${alert.workstation_id}) from UEBA alert.`,
    severity: 'critical',
  });

  return {
    alertId: input.alertId,
    status: 'frozen',
    revokedSessions,
    frozenSessionId,
  };
}
