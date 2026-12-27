import type { PoolClient } from 'pg';
import { ProblemError } from '../../lib/errors.js';
import type { AuthContext } from '../../plugins/authContext.js';
import { appendAuditEntry } from '../audit/auditService.js';
import { assertLeadAccess } from '../auth/rbac.js';

export const DISPOSITION_UNDO_WINDOW_MS = 15_000;

interface LeadAccessRow {
  id: string;
  tenant_id: string;
  token: string;
  owner_id: string;
  owner_pod: string | null;
  lifecycle_state: 'active' | 'quarantined' | 'purged';
}

async function requireAccessibleLead(client: PoolClient, auth: AuthContext, token: string): Promise<LeadAccessRow> {
  const result = await client.query<LeadAccessRow>(
    `SELECT l.id, l.tenant_id, l.token, l.owner_id, u.pod AS owner_pod, l.lifecycle_state
       FROM leads l
       JOIN users u ON u.id = l.owner_id AND u.tenant_id = l.tenant_id
      WHERE l.tenant_id = $1 AND l.token = $2
      LIMIT 1`,
    [auth.tenantId, token],
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new ProblemError(404, 'not-found', 'The requested resource could not be found.');
  }
  assertLeadAccess({
    actor: { tenantId: auth.tenantId, userId: auth.userId, role: auth.role, pod: auth.pod },
    lead: {
      tenantId: row.tenant_id,
      ownerId: row.owner_id,
      ownerPod: row.owner_pod,
      lifecycleState: row.lifecycle_state,
    },
  });
  return row;
}

export async function startCall(client: PoolClient, auth: AuthContext, token: string) {
  const lead = await requireAccessibleLead(client, auth, token);
  await appendAuditEntry(client, {
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.userName,
    actorRole: auth.role,
    workstationId: auth.workstationId,
    action: 'CALL_STARTED',
    leadToken: lead.token,
    summary: `Started masked WebRTC call for ${lead.token}.`,
    severity: 'info',
  });
  return { token: lead.token, status: 'ringing', masked: true };
}

export async function endCall(
  client: PoolClient,
  auth: AuthContext,
  input: { token: string; durationSec: number; summary: string },
) {
  const lead = await requireAccessibleLead(client, auth, input.token);
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO channel_events (tenant_id, lead_id, channel, direction, author, body, duration_sec, meta)
     VALUES ($1, $2, 'voice', 'outbound', $3, $4, $5, 'WebRTC-PSTN · Masked Call')
     RETURNING id`,
    [auth.tenantId, lead.id, auth.userName, input.summary, input.durationSec],
  );
  await appendAuditEntry(client, {
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.userName,
    actorRole: auth.role,
    workstationId: auth.workstationId,
    action: 'CALL_ENDED',
    leadToken: lead.token,
    summary: `Ended masked call (${input.durationSec}s) for ${lead.token}.`,
    severity: 'info',
  });
  return { eventId: inserted.rows[0]?.id ?? null, token: lead.token, durationSec: input.durationSec };
}

export async function saveDisposition(
  client: PoolClient,
  auth: AuthContext,
  input: { token: string; outcome: string; note: string; now?: Date },
) {
  const lead = await requireAccessibleLead(client, auth, input.token);
  const savedAt = input.now ?? new Date();
  const body = input.note ? `Disposition: ${input.outcome} — ${input.note}` : `Disposition: ${input.outcome}`;
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO channel_events (tenant_id, lead_id, channel, direction, author, body, occurred_at, meta)
     VALUES ($1, $2, 'system', 'system', $3, $4, $5, 'Post-Call Disposition')
     RETURNING id`,
    [auth.tenantId, lead.id, auth.userName, body, savedAt],
  );
  await appendAuditEntry(client, {
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.userName,
    actorRole: auth.role,
    workstationId: auth.workstationId,
    action: 'DISPOSITION_SAVED',
    leadToken: lead.token,
    summary: `Saved call disposition "${input.outcome}" for ${lead.token}.`,
    severity: 'info',
    occurredAt: savedAt,
  });
  return {
    eventId: inserted.rows[0]?.id ?? null,
    token: lead.token,
    outcome: input.outcome,
    savedAt: savedAt.toISOString(),
    undoWindowMs: DISPOSITION_UNDO_WINDOW_MS,
  };
}

export async function undoDisposition(
  client: PoolClient,
  auth: AuthContext,
  input: { token: string; eventId: string; savedAt: Date; now?: Date },
) {
  const lead = await requireAccessibleLead(client, auth, input.token);
  const now = input.now ?? new Date();
  if (now.getTime() - input.savedAt.getTime() > DISPOSITION_UNDO_WINDOW_MS) {
    throw new ProblemError(409, 'undo-window-expired', 'Disposition undo window has expired.');
  }
  const deleted = await client.query(
    `DELETE FROM channel_events WHERE tenant_id = $1 AND lead_id = $2 AND id = $3`,
    [auth.tenantId, lead.id, input.eventId],
  );
  if ((deleted.rowCount ?? 0) === 0) {
    throw new ProblemError(404, 'not-found', 'Disposition event not found.');
  }
  return { undone: true, eventId: input.eventId };
}
