import type { PoolClient } from 'pg';
import type { AdapterRegistry, MessagingChannel } from '../../adapters/types.js';
import { ProblemError } from '../../lib/errors.js';
import { countSmsSegments, isWithinCallingHours, validateDltContent } from '../../lib/smsGuardrails.js';
import type { AuthContext } from '../../plugins/authContext.js';
import type { ChannelType } from '../../types/domain.js';
import { appendAuditEntry } from '../audit/auditService.js';
import { assertLeadAccess } from '../auth/rbac.js';

interface MessagingLeadRow {
  id: string;
  tenant_id: string;
  token: string;
  owner_id: string;
  owner_pod: string | null;
  lifecycle_state: 'active' | 'quarantined' | 'purged';
  wa_window_expires_at: Date | null;
  opted_out: boolean | null;
}

export interface SendMessageInput {
  token: string;
  channel: Exclude<ChannelType, 'system'>;
  body: string;
  templateName?: string;
  now?: Date;
}

async function loadMessagingLead(client: PoolClient, auth: AuthContext, token: string): Promise<MessagingLeadRow> {
  const result = await client.query<MessagingLeadRow>(
    `SELECT l.id, l.tenant_id, l.token, l.owner_id, u.pod AS owner_pod,
            l.lifecycle_state, l.wa_window_expires_at,
            (SELECT c.opted_out FROM consent_records c
              WHERE c.tenant_id = l.tenant_id AND c.lead_id = l.id
              ORDER BY c.recorded_at DESC LIMIT 1) AS opted_out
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

export async function listLeadEvents(client: PoolClient, auth: AuthContext, token: string) {
  const lead = await loadMessagingLead(client, auth, token);
  const result = await client.query(
    `SELECT id, $3::text AS "leadToken", channel, direction, author, body, occurred_at AS timestamp,
            duration_sec AS "durationSec", wa_status AS "waStatus", template_name AS "templateName", meta
       FROM channel_events
      WHERE tenant_id = $1 AND lead_id = $2
      ORDER BY occurred_at ASC
      LIMIT 200`,
    [auth.tenantId, lead.id, lead.token],
  );
  return { items: result.rows };
}

export async function sendMessage(
  client: PoolClient,
  auth: AuthContext,
  registry: AdapterRegistry,
  input: SendMessageInput,
) {
  const now = input.now ?? new Date();
  const lead = await loadMessagingLead(client, auth, input.token);

  if (input.channel === 'internal_note') {
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO channel_events (tenant_id, lead_id, channel, direction, author, body, occurred_at)
       VALUES ($1, $2, 'internal_note', 'internal', $3, $4, $5)
       RETURNING id`,
      [auth.tenantId, lead.id, auth.userName, input.body, now],
    );
    await appendAuditEntry(client, {
      tenantId: auth.tenantId,
      actorUserId: auth.userId,
      actorName: auth.userName,
      actorRole: auth.role,
      workstationId: auth.workstationId,
      action: 'INTERNAL_NOTE_ADDED',
      leadToken: lead.token,
      summary: `Added internal note on ${lead.token}.`,
      severity: 'info',
      occurredAt: now,
    });
    return {
      id: inserted.rows[0]?.id ?? null,
      channel: 'internal_note' as const,
      direction: 'internal' as const,
      templateName: undefined,
    };
  }

  if (lead.opted_out === true) {
    throw new ProblemError(
      409,
      'opted-out',
      'Lead has opted out across channels. Outbound communication is blocked.',
    );
  }

  if (input.channel === 'whatsapp') {
    const expiresAt = lead.wa_window_expires_at instanceof Date ? lead.wa_window_expires_at : lead.wa_window_expires_at ? new Date(lead.wa_window_expires_at) : null;
    const cswOpen = expiresAt !== null && expiresAt.getTime() > now.getTime();
    if (!cswOpen && input.templateName === undefined) {
      throw new ProblemError(
        422,
        'wa-csw-expired',
        'WhatsApp 24-hour customer service window has expired. Select an approved template.',
      );
    }
  }

  if (input.channel === 'sms') {
    if (!isWithinCallingHours(now)) {
      throw new ProblemError(
        422,
        'outside-calling-hours',
        'SMS cannot be sent outside IST calling hours (09:00–21:00).',
      );
    }
    const dlt = validateDltContent(input.body);
    if (!dlt.valid) {
      throw new ProblemError(
        422,
        'dlt-validation-failed',
        dlt.errors[0]?.message ?? 'SMS content failed DLT validation.',
        { errors: dlt.errors.map((e) => ({ field: 'body', code: e.code, message: e.message })) },
      );
    }
  }

  const adapter = registry.get(input.channel as MessagingChannel);
  const sent = await adapter.send({
    tenantId: auth.tenantId,
    leadToken: lead.token,
    body: input.body,
    templateName: input.templateName,
  });

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO channel_events (tenant_id, lead_id, channel, direction, author, body, occurred_at, wa_status, template_name, meta)
     VALUES ($1, $2, $3, 'outbound', $4, $5, $6, $7, $8, $9)
     RETURNING id`,
    [
      auth.tenantId,
      lead.id,
      input.channel,
      auth.userName,
      input.body,
      now,
      input.channel === 'whatsapp' ? sent.status : null,
      input.templateName ?? null,
      input.channel === 'sms' ? `${countSmsSegments(input.body).encoding}` : null,
    ],
  );

  await appendAuditEntry(client, {
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.userName,
    actorRole: auth.role,
    workstationId: auth.workstationId,
    action: 'MESSAGE_SENT',
    leadToken: lead.token,
    summary: `Sent ${input.channel} message on ${lead.token}${input.templateName ? ` (${input.templateName})` : ''}.`,
    severity: 'info',
    occurredAt: now,
  });

  return {
    id: inserted.rows[0]?.id ?? null,
    channel: input.channel,
    providerMessageId: sent.providerMessageId,
    status: sent.status,
    templateName: input.templateName,
  };
}
