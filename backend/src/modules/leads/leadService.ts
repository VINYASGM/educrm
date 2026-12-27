import type { PoolClient } from 'pg';
import {
  computeBlindIndex,
  encryptPii,
  normalizePhone,
  type EncryptionKeyring,
  type KeyMaterial,
} from '../../lib/crypto.js';
import { ProblemError } from '../../lib/errors.js';
import { encodeCursor, parsePagination } from '../../lib/pagination.js';
import type { AuthContext } from '../../plugins/authContext.js';
import type { AdmissionStage, ChannelType, LeadSource } from '../../types/domain.js';
import { appendAuditEntry } from '../audit/auditService.js';
import { assertExportBlocked, assertLeadAccess, assertRoleAllowed } from '../auth/rbac.js';

interface LeadDbRow {
  id: string;
  tenant_id: string;
  token: string;
  display_name: string;
  programme: string;
  campus: string;
  language: string;
  source: LeadSource;
  stage: AdmissionStage;
  owner_id: string;
  owner_name: string;
  owner_pod: string | null;
  masked_phone: string;
  masked_email: string;
  masked_govt_id: string | null;
  phone_last4_hint: string;
  has_alternate_contact: boolean;
  alternate_count: number;
  last_channel: Exclude<ChannelType, 'internal_note' | 'system'>;
  last_activity_at: Date;
  sla_due_at: Date | null;
  sla_breached: boolean;
  missed_call: boolean;
  wa_window_expires_at: Date | null;
  lifecycle_state: 'active' | 'quarantined' | 'purged';
  version: number;
  is_demo_data: boolean;
  consent_enquiry?: boolean | null;
  consent_promo?: boolean | null;
  consent_recording?: boolean | null;
  consent_is_minor?: boolean | null;
  consent_opted_out?: boolean | null;
  consent_notice_version?: string | null;
  consent_updated_at?: Date | null;
}

function toIso(value: Date | null | undefined): string | undefined {
  if (!value) return undefined;
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function mapLeadSummary(row: LeadDbRow) {
  return {
    token: row.token,
    displayName: row.display_name,
    programme: row.programme,
    campus: row.campus,
    language: row.language,
    source: row.source,
    stage: row.stage,
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    maskedPhone: row.masked_phone,
    maskedEmail: row.masked_email,
    maskedGovtId: row.masked_govt_id ?? undefined,
    phoneLast4Hint: row.phone_last4_hint,
    hasAlternateContact: row.has_alternate_contact,
    alternateCount: row.alternate_count,
    lastChannel: row.last_channel,
    lastActivityAt: toIso(row.last_activity_at),
    slaDueAt: toIso(row.sla_due_at),
    slaBreached: row.sla_breached,
    missedCall: row.missed_call,
    waWindowExpiresAt: toIso(row.wa_window_expires_at),
    lifecycleState: row.lifecycle_state,
    version: row.version,
    isDemoData: row.is_demo_data,
    ...(row.consent_notice_version !== undefined && row.consent_notice_version !== null
      ? {
          consent: {
            enquiry: Boolean(row.consent_enquiry),
            promo: Boolean(row.consent_promo),
            recording: Boolean(row.consent_recording),
            isMinor: Boolean(row.consent_is_minor),
            optedOut: Boolean(row.consent_opted_out),
            noticeVersion: row.consent_notice_version,
            updatedAt: toIso(row.consent_updated_at) ?? new Date().toISOString(),
          },
        }
      : {}),
  };
}

async function loadLeadRow(client: PoolClient, tenantId: string, token: string): Promise<LeadDbRow> {
  const result = await client.query<LeadDbRow>(
    `SELECT l.id, l.tenant_id, l.token, l.display_name, l.programme, l.campus, l.language,
            l.source, l.stage, l.owner_id, u.name AS owner_name, u.pod AS owner_pod,
            l.masked_phone, l.masked_email, l.masked_govt_id, l.phone_last4_hint,
            l.has_alternate_contact, l.alternate_count, l.last_channel, l.last_activity_at,
            l.sla_due_at, l.sla_breached, l.missed_call, l.wa_window_expires_at,
            l.lifecycle_state, l.version, l.is_demo_data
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

export async function listLeads(
  client: PoolClient,
  auth: AuthContext,
  query: { limit?: unknown; cursor?: unknown; stage?: AdmissionStage; source?: LeadSource },
) {
  const { limit, cursor } = parsePagination(query);
  const params: unknown[] = [auth.tenantId];
  const conditions: string[] = ['l.tenant_id = $1'];

  if (auth.role !== 'dpo') {
    conditions.push(`l.lifecycle_state = 'active'`);
  }
  if (auth.role === 'counsellor') {
    params.push(auth.userId);
    conditions.push(`l.owner_id = $${params.length}`);
  } else if (auth.role === 'team_lead') {
    params.push(auth.pod ?? '');
    conditions.push(`u.pod = $${params.length}`);
  }
  if (query.stage !== undefined) {
    params.push(query.stage);
    conditions.push(`l.stage = $${params.length}`);
  }
  if (query.source !== undefined) {
    params.push(query.source);
    conditions.push(`l.source = $${params.length}`);
  }
  if (cursor !== null) {
    params.push(new Date(cursor.k), cursor.id);
    conditions.push(
      `(l.last_activity_at, l.id) < ($${params.length - 1}::timestamptz, $${params.length}::uuid)`,
    );
  }

  params.push(limit + 1);
  const result = await client.query<LeadDbRow>(
    `SELECT l.id, l.tenant_id, l.token, l.display_name, l.programme, l.campus, l.language,
            l.source, l.stage, l.owner_id, u.name AS owner_name, u.pod AS owner_pod,
            l.masked_phone, l.masked_email, l.masked_govt_id, l.phone_last4_hint,
            l.has_alternate_contact, l.alternate_count, l.last_channel, l.last_activity_at,
            l.sla_due_at, l.sla_breached, l.missed_call, l.wa_window_expires_at,
            l.lifecycle_state, l.version, l.is_demo_data,
            c.enquiry AS consent_enquiry, c.promo AS consent_promo,
            c.recording AS consent_recording, c.is_minor AS consent_is_minor,
            c.opted_out AS consent_opted_out, c.notice_version AS consent_notice_version,
            c.recorded_at AS consent_updated_at
       FROM leads l
       JOIN users u ON u.id = l.owner_id AND u.tenant_id = l.tenant_id
       LEFT JOIN LATERAL (
         SELECT enquiry, promo, recording, is_minor, opted_out, notice_version, recorded_at
           FROM consent_records cr
          WHERE cr.tenant_id = l.tenant_id AND cr.lead_id = l.id
          ORDER BY cr.recorded_at DESC
          LIMIT 1
       ) c ON true
      WHERE ${conditions.join(' AND ')}
      ORDER BY l.last_activity_at DESC, l.id DESC
      LIMIT $${params.length}`,
    params,
  );

  const hasMore = result.rows.length > limit;
  const pageRows = hasMore ? result.rows.slice(0, limit) : result.rows;
  const lastRow = pageRows[pageRows.length - 1];

  return {
    items: pageRows.map(mapLeadSummary),
    nextCursor:
      hasMore && lastRow !== undefined
        ? encodeCursor({ k: toIso(lastRow.last_activity_at) ?? '', id: lastRow.id })
        : null,
  };
}

export async function getLeadByToken(client: PoolClient, auth: AuthContext, token: string) {
  const row = await loadLeadRow(client, auth.tenantId, token);
  assertLeadAccess({
    actor: { tenantId: auth.tenantId, userId: auth.userId, role: auth.role, pod: auth.pod },
    lead: {
      tenantId: row.tenant_id,
      ownerId: row.owner_id,
      ownerPod: row.owner_pod,
      lifecycleState: row.lifecycle_state,
    },
  });

  const [households, docs, consent, snippets] = await Promise.all([
    client.query(
      `SELECT member_token AS token, member_name AS name, relation, masked_phone AS "maskedPhone", programme, stage
         FROM households
        WHERE tenant_id = $1 AND lead_id = $2
        ORDER BY created_at ASC`,
      [auth.tenantId, row.id],
    ),
    client.query(
      `SELECT id, label, status, uploaded_at AS "uploadedAt", preview_note AS "previewNote"
         FROM doc_checklist
        WHERE tenant_id = $1 AND lead_id = $2
        ORDER BY created_at ASC`,
      [auth.tenantId, row.id],
    ),
    client.query(
      `SELECT enquiry, promo, recording, is_minor AS "isMinor", opted_out AS "optedOut",
              notice_version AS "noticeVersion", recorded_at AS "updatedAt"
         FROM consent_records
        WHERE tenant_id = $1 AND lead_id = $2
        ORDER BY recorded_at DESC
        LIMIT 1`,
      [auth.tenantId, row.id],
    ),
    client.query(
      `SELECT id, title, programme, body, source_label AS "sourceLabel",
              last_verified AS "lastVerified", verified_by_human AS "verifiedByHuman"
         FROM knowledge_snippets
        WHERE tenant_id = $1
        ORDER BY last_verified DESC
        LIMIT 20`,
      [auth.tenantId],
    ),
  ]);

  return {
    ...mapLeadSummary(row),
    household: households.rows,
    docs: docs.rows,
    consent: consent.rows[0] ?? null,
    snippets: snippets.rows,
  };
}

export async function updateLeadStage(
  client: PoolClient,
  auth: AuthContext,
  input: { token: string; stage: AdmissionStage; expectedVersion: number },
) {
  const row = await loadLeadRow(client, auth.tenantId, input.token);
  assertLeadAccess({
    actor: { tenantId: auth.tenantId, userId: auth.userId, role: auth.role, pod: auth.pod },
    lead: {
      tenantId: row.tenant_id,
      ownerId: row.owner_id,
      ownerPod: row.owner_pod,
      lifecycleState: row.lifecycle_state,
    },
  });

  const updated = await client.query<{ version: number; stage: AdmissionStage }>(
    `UPDATE leads
        SET stage = $3,
            version = version + 1,
            last_activity_at = now(),
            updated_at = now()
      WHERE tenant_id = $1 AND id = $2 AND version = $4
      RETURNING version, stage`,
    [auth.tenantId, row.id, input.stage, input.expectedVersion],
  );
  const next = updated.rows[0];
  if (next === undefined) {
    throw new ProblemError(
      409,
      'conflict',
      'Lead was modified by another action. Refresh and retry.',
    );
  }

  await appendAuditEntry(client, {
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.userName,
    actorRole: auth.role,
    workstationId: auth.workstationId,
    action: 'STAGE_UPDATED',
    leadToken: row.token,
    summary: `Updated stage from ${row.stage} to ${input.stage} (${row.token}).`,
    severity: 'info',
  });

  return { token: row.token, stage: next.stage, version: next.version };
}

export async function addAlternateContactBlind(
  client: PoolClient,
  auth: AuthContext,
  input: {
    token: string;
    rawPhone: string;
    keyring: EncryptionKeyring;
    hmacKey: KeyMaterial;
  },
) {
  const row = await loadLeadRow(client, auth.tenantId, input.token);
  assertLeadAccess({
    actor: { tenantId: auth.tenantId, userId: auth.userId, role: auth.role, pod: auth.pod },
    lead: {
      tenantId: row.tenant_id,
      ownerId: row.owner_id,
      ownerPod: row.owner_pod,
      lifecycleState: row.lifecycle_state,
    },
  });

  const normalized = normalizePhone(input.rawPhone);
  const last4Hint = normalized.slice(-4);
  const slot = `alt_${row.alternate_count + 1}`;
  const encrypted = encryptPii(normalized, input.keyring);
  const blindHash = computeBlindIndex('phone', normalized, input.hmacKey);

  await client.query(
    `INSERT INTO pii_vault (tenant_id, lead_id, kind, slot, key_version, ciphertext, blind_hash, last4_hint)
     VALUES ($1, $2, 'phone', $3, $4, $5, $6, $7)`,
    [auth.tenantId, row.id, slot, encrypted.keyVersion, encrypted.ciphertext, blindHash, last4Hint],
  );

  const updated = await client.query<{ alternate_count: number }>(
    `UPDATE leads
        SET has_alternate_contact = true,
            alternate_count = alternate_count + 1,
            version = version + 1,
            updated_at = now()
      WHERE tenant_id = $1 AND id = $2
      RETURNING alternate_count`,
    [auth.tenantId, row.id],
  );
  const alternateCount = updated.rows[0]?.alternate_count ?? row.alternate_count + 1;

  await appendAuditEntry(client, {
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.userName,
    actorRole: auth.role,
    workstationId: auth.workstationId,
    action: 'ALT_CONTACT_ADDED',
    leadToken: row.token,
    summary: `Added alternate contact blindly (••••${last4Hint}) to ${row.token}.`,
    severity: 'info',
  });

  return {
    token: row.token,
    added: true,
    alternateCount,
    last4Hint,
  };
}

export async function reassignLead(
  client: PoolClient,
  auth: AuthContext,
  input: { token: string; newOwnerId: string },
) {
  assertRoleAllowed(auth.role, ['team_lead', 'manager']);
  const row = await loadLeadRow(client, auth.tenantId, input.token);
  assertLeadAccess({
    actor: { tenantId: auth.tenantId, userId: auth.userId, role: auth.role, pod: auth.pod },
    lead: {
      tenantId: row.tenant_id,
      ownerId: row.owner_id,
      ownerPod: row.owner_pod,
      lifecycleState: row.lifecycle_state,
    },
  });

  const targetOwner = await client.query<{ id: string; name: string }>(
    `SELECT id, name FROM users WHERE tenant_id = $1 AND id = $2 AND is_active = true LIMIT 1`,
    [auth.tenantId, input.newOwnerId],
  );
  if (targetOwner.rows[0] === undefined) {
    throw new ProblemError(404, 'not-found', 'Active replacement owner not found.');
  }

  await client.query(
    `UPDATE leads
        SET owner_id = $3,
            version = version + 1,
            updated_at = now()
      WHERE tenant_id = $1 AND id = $2`,
    [auth.tenantId, row.id, input.newOwnerId],
  );

  await appendAuditEntry(client, {
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.userName,
    actorRole: auth.role,
    workstationId: auth.workstationId,
    action: 'STAGE_UPDATED',
    leadToken: row.token,
    summary: `Reassigned ${row.token} to ${targetOwner.rows[0].name}.`,
    severity: 'info',
  });

  return { token: row.token, ownerId: input.newOwnerId, reassigned: true };
}

export async function denyLeadExport(client: PoolClient, auth: AuthContext): Promise<never> {
  await appendAuditEntry(client, {
    tenantId: auth.tenantId,
    actorUserId: auth.userId,
    actorName: auth.userName,
    actorRole: auth.role,
    workstationId: auth.workstationId,
    action: 'EXPORT_DENIED',
    leadToken: null,
    summary: `Bulk lead export attempt blocked for ${auth.role} scope (zero-exfiltration policy).`,
    severity: 'warn',
  });
  return assertExportBlocked();
}
