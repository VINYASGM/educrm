import type { PoolClient } from 'pg';
import { ProblemError } from '../../lib/errors.js';
import type { AuthContext } from '../../plugins/authContext.js';
import { assertLeadAccess } from '../auth/rbac.js';

export async function listCalendarSlots(client: PoolClient, auth: AuthContext) {
  const params: unknown[] = [auth.tenantId];
  const conditions: string[] = ['c.tenant_id = $1'];
  if (auth.role === 'counsellor') {
    params.push(auth.userId);
    conditions.push(`c.owner_id = $${params.length}`);
  } else if (auth.role === 'team_lead') {
    params.push(auth.pod ?? '');
    conditions.push(`u.pod = $${params.length}`);
  }

  const result = await client.query(
    `SELECT c.id, l.token AS "leadToken", l.display_name AS "leadName", l.programme,
            c.type, c.scheduled_for AS "scheduledFor", u.name AS "ownerName", c.status
       FROM calendar_slots c
       JOIN leads l ON l.id = c.lead_id AND l.tenant_id = c.tenant_id
       JOIN users u ON u.id = c.owner_id AND u.tenant_id = c.tenant_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY c.scheduled_for ASC
      LIMIT 100`,
    params,
  );
  return { items: result.rows };
}

export async function createCalendarSlot(
  client: PoolClient,
  auth: AuthContext,
  input: { leadToken: string; type: 'callback' | 'video_demo' | 'walk_in'; scheduledFor: string },
) {
  const leadRes = await client.query<{
    id: string;
    tenant_id: string;
    owner_id: string;
    owner_pod: string | null;
    lifecycle_state: 'active' | 'quarantined' | 'purged';
  }>(
    `SELECT l.id, l.tenant_id, l.owner_id, u.pod AS owner_pod, l.lifecycle_state
       FROM leads l
       JOIN users u ON u.id = l.owner_id AND u.tenant_id = l.tenant_id
      WHERE l.tenant_id = $1 AND l.token = $2
      LIMIT 1`,
    [auth.tenantId, input.leadToken],
  );
  const lead = leadRes.rows[0];
  if (lead === undefined) {
    throw new ProblemError(404, 'not-found', 'The requested resource could not be found.');
  }
  assertLeadAccess({
    actor: { tenantId: auth.tenantId, userId: auth.userId, role: auth.role, pod: auth.pod },
    lead: {
      tenantId: lead.tenant_id,
      ownerId: lead.owner_id,
      ownerPod: lead.owner_pod,
      lifecycleState: lead.lifecycle_state,
    },
  });

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO calendar_slots (tenant_id, lead_id, owner_id, type, scheduled_for, status)
     VALUES ($1, $2, $3, $4, $5, 'upcoming')
     RETURNING id`,
    [auth.tenantId, lead.id, auth.userId, input.type, new Date(input.scheduledFor)],
  );
  return {
    id: inserted.rows[0]?.id ?? null,
    leadToken: input.leadToken,
    type: input.type,
    scheduledFor: input.scheduledFor,
    status: 'upcoming' as const,
  };
}
