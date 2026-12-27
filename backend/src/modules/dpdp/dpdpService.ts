import type { PoolClient } from 'pg';
import { ProblemError } from '../../lib/errors.js';
import type { AuthContext } from '../../plugins/authContext.js';
import { appendAuditEntry } from '../audit/auditService.js';
import { assertLeadAccess, assertRoleAllowed } from '../auth/rbac.js';
import { addHashesToSuppression } from './suppressionService.js';

const MS_PER_DAY = 86_400_000;
export const DPDP_DSR_SLA_DAYS = 90;
export const DPDP_RULE8_PURGE_DAYS = 366;

interface DpdpLeadRow {
  id: string;
  tenant_id: string;
  token: string;
  display_name: string;
  owner_id: string;
  owner_pod: string | null;
  lifecycle_state: 'active' | 'quarantined' | 'purged';
  phone_last4_hint: string;
}

async function loadLeadForDpdp(client: PoolClient, tenantId: string, token: string): Promise<DpdpLeadRow> {
  const result = await client.query<DpdpLeadRow>(
    `SELECT l.id, l.tenant_id, l.token, l.display_name, l.owner_id, u.pod AS owner_pod,
            l.lifecycle_state, l.phone_last4_hint
       FROM leads l
       JOIN users u ON u.id = l.owner_id AND u.tenant_id = l.tenant_id
      WHERE l.tenant_id = $1 AND l.token = $2
      LIMIT 1`,
    [tenantId, token],
  );
  const row = result.rows[0];
  if (row === undefined) {
    throw new ProblemError(404, 'not-found', 'The requested resource could not be found.');
  }
  return row;
}

export async function optOutLeadCrossChannel(
  client: PoolClient,
  auth: AuthContext,
  token: string,
) {
  const lead = await loadLeadForDpdp(client, auth.tenantId, token);
  assertLeadAccess({
    actor: { tenantId: auth.tenantId, userId: auth.userId, role: auth.role, pod: auth.pod },
    lead: {
      tenantId: lead.tenant_id,
      ownerId: lead.owner_id,
      ownerPod: lead.owner_pod,
      lifecycleState: lead.lifecycle_state,
    },
  });

  await client.query(
    `INSERT INTO consent_records (tenant_id, lead_id, enquiry, promo, recording, is_minor, opted_out, notice_version)
     VALUES ($1, $2, true, false, false, false, true, 'DPDP-R3 v2.1 (OPT-OUT)')`,
    [auth.tenantId, lead.id],
  );

  const hashRows = await client.query<{ blind_hash: string }>(
    `SELECT blind_hash FROM pii_vault WHERE tenant_id = $1 AND lead_id = $2 AND blind_hash IS NOT NULL`,
    [auth.tenantId, lead.id],
  );
  const hashes = hashRows.rows.map((row) => row.blind_hash);
  const suppressedHashCount = await addHashesToSuppression(client, {
    tenantId: auth.tenantId,
    hashes,
    reason: 'cross_channel_opt_out',
    sourceLeadToken: lead.token,
  });

  await appendAuditEntry(client, {
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.userName,
    actorRole: auth.role,
    workstationId: auth.workstationId,
    action: 'CONSENT_OPTOUT_SYNCED',
    leadToken: lead.token,
    summary: `Cross-channel opt-out synced for ${lead.token} (${suppressedHashCount} hash(es) suppressed).`,
    severity: 'info',
  });

  return { token: lead.token, optedOut: true, suppressedHashCount };
}

export async function initiateRule8Erasure(
  client: PoolClient,
  auth: AuthContext,
  input: { token: string; now?: Date },
) {
  assertRoleAllowed(auth.role, ['dpo']);
  const now = input.now ?? new Date();
  const lead = await loadLeadForDpdp(client, auth.tenantId, input.token);

  const hashRows = await client.query<{ blind_hash: string }>(
    `SELECT blind_hash FROM pii_vault WHERE tenant_id = $1 AND lead_id = $2 AND blind_hash IS NOT NULL`,
    [auth.tenantId, lead.id],
  );
  const hashes = hashRows.rows.map((row) => row.blind_hash);
  const suppressedHashCount = await addHashesToSuppression(client, {
    tenantId: auth.tenantId,
    hashes,
    reason: 'dpdp_erasure_sec12',
    sourceLeadToken: lead.token,
  });

  await client.query(
    `UPDATE leads
        SET lifecycle_state = 'quarantined',
            version = version + 1,
            updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [auth.tenantId, lead.id],
  );

  const slaDueAt = new Date(now.getTime() + DPDP_DSR_SLA_DAYS * MS_PER_DAY);
  const purgeDueAt = new Date(now.getTime() + DPDP_RULE8_PURGE_DAYS * MS_PER_DAY);
  const subjectLabel = `${lead.display_name.split(' ')[0] ?? 'Subject'} (+91 ••••••${lead.phone_last4_hint})`;

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO dpdp_ledger (
       tenant_id, lead_id, lead_token, subject_label, state, request_type,
       requested_at, sla_due_at, purge_due_at, suppressed_hash_count
     ) VALUES ($1, $2, $3, $4, 'Quarantined', 'Erasure (Sec 12)', $5, $6, $7, $8)
     RETURNING id`,
    [auth.tenantId, lead.id, lead.token, subjectLabel, now, slaDueAt, purgeDueAt, suppressedHashCount],
  );

  await appendAuditEntry(client, {
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.userName,
    actorRole: auth.role,
    workstationId: auth.workstationId,
    action: 'CONSENT_OPTOUT_SYNCED',
    leadToken: lead.token,
    summary: `Initiated DPDP Rule 8(3) erasure quarantine for ${lead.token}; purge due ${purgeDueAt.toISOString().slice(0, 10)}.`,
    severity: 'warn',
    occurredAt: now,
  });

  return {
    id: inserted.rows[0]?.id ?? null,
    leadToken: lead.token,
    state: 'Quarantined' as const,
    suppressedHashCount,
    slaDueAt,
    purgeDueAt,
  };
}

export async function listDpdpLedger(client: PoolClient, auth: AuthContext) {
  assertRoleAllowed(auth.role, ['manager', 'dpo']);
  const result = await client.query<{
    id: string;
    lead_token: string;
    subject_label: string;
    state: 'Active' | 'Quarantined' | 'Purged';
    request_type: string;
    purge_due_at: Date;
    sla_due_at: Date;
    suppressed_hash_count: number;
  }>(
    `SELECT id, lead_token, subject_label, state, request_type, purge_due_at, sla_due_at, suppressed_hash_count
       FROM dpdp_ledger
      WHERE tenant_id = $1
      ORDER BY requested_at DESC
      LIMIT 100`,
    [auth.tenantId],
  );
  const nowMs = Date.now();
  return result.rows.map((row) => ({
    id: row.id,
    leadToken: row.lead_token,
    subjectLabel: row.subject_label,
    state: row.state,
    requestType: row.request_type,
    purgeDueDate: (row.purge_due_at instanceof Date ? row.purge_due_at : new Date(row.purge_due_at)).toISOString().slice(0, 10),
    slaDaysLeft: Math.max(0, Math.ceil(((row.sla_due_at instanceof Date ? row.sla_due_at : new Date(row.sla_due_at)).getTime() - nowMs) / MS_PER_DAY)),
    suppressedHashCount: row.suppressed_hash_count,
  }));
}
