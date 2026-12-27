import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import type { PoolClient } from 'pg';
import {
  encryptPii,
  generateLeadToken,
  normalizePhone,
  type EncryptionKeyring,
  type KeyMaterial,
} from '../../lib/crypto.js';
import { ProblemError } from '../../lib/errors.js';
import { maskEmail, maskPhone } from '../../lib/masking.js';
import type { LeadSource } from '../../types/domain.js';
import { allocateOwner, type CounsellorCandidate } from './allocationService.js';
import { checkLeadDedupeAndSuppression } from './dedupeService.js';
import { webhookLeadSchema } from './schemas.js';

const HEX_64_PATTERN = /^[0-9a-f]{64}$/i;

export function verifyWebhookSignature(
  rawBody: string,
  signatureHeader: string | undefined,
  secret: string,
): boolean {
  if (typeof signatureHeader !== 'string' || !HEX_64_PATTERN.test(signatureHeader.trim())) {
    return false;
  }
  const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const actualBuf = Buffer.from(signatureHeader.trim().toLowerCase(), 'hex');
  const expectedBuf = Buffer.from(expected, 'hex');
  return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
}

export interface IngestLeadInput {
  tenantId: string;
  source: LeadSource;
  displayName: string;
  programme: string;
  campus: string;
  language: 'English' | 'Hindi' | 'Kannada' | 'Tamil' | 'Hinglish';
  phone: string;
  email: string;
  campaign?: string;
  noticeVersion: string;
  keyring: EncryptionKeyring;
  hmacKey: KeyMaterial;
}

export type IngestLeadOutcome =
  | { status: 'created'; token: string; leadId: string; maskedPhone: string }
  | { status: 'duplicate'; token: string; maskedPhone: string }
  | { status: 'suppressed'; maskedPhone: string };

export async function ingestLead(
  client: PoolClient,
  input: IngestLeadInput,
): Promise<IngestLeadOutcome> {
  const maskedPhone = maskPhone(input.phone);
  const maskedEmail = maskEmail(input.email);
  const dedupe = await checkLeadDedupeAndSuppression(client, {
    tenantId: input.tenantId,
    phone: input.phone,
    email: input.email,
    hmacKey: input.hmacKey,
  });

  if (dedupe.status === 'suppressed') {
    return { status: 'suppressed', maskedPhone };
  }
  if (dedupe.status === 'duplicate') {
    return { status: 'duplicate', token: dedupe.token, maskedPhone };
  }

  const candidateResult = await client.query<{
    id: string;
    active_leads: number;
    capacity_cap: number;
    is_active: boolean;
    buddy_user_id: string | null;
  }>(
    `SELECT u.id,
            COALESCE((
              SELECT count(*)::int FROM leads l
               WHERE l.tenant_id = u.tenant_id
                 AND l.owner_id = u.id
                 AND l.lifecycle_state = 'active'
                 AND l.stage NOT IN ('enrolled', 'lost')
            ), 0) AS active_leads,
            u.capacity_cap,
            u.is_active,
            u.buddy_user_id
       FROM users u
      WHERE u.tenant_id = $1 AND u.role = 'counsellor' AND u.is_active = true`,
    [input.tenantId],
  );

  const candidates: CounsellorCandidate[] = candidateResult.rows.map((row) => ({
    userId: row.id,
    activeLeads: Number(row.active_leads),
    capacityCap: row.capacity_cap,
    weight: 1,
    isActive: row.is_active,
    onLeave: false,
    buddyUserId: row.buddy_user_id,
  }));
  const ownerId = allocateOwner(candidates);

  const token = generateLeadToken();
  const normalizedPhone = normalizePhone(input.phone);
  const last4Hint = normalizedPhone.slice(-4);
  const lastChannel = input.source === 'Walk-In QR' ? 'walk_in' : input.source === 'Missed Call' ? 'voice' : 'web_chat';

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO leads (
       tenant_id, token, display_name, programme, campus, language, source, stage,
       owner_id, masked_phone, masked_email, phone_last4_hint, last_channel, last_activity_at, is_demo_data
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'new', $8, $9, $10, $11, $12, now(), true)
     RETURNING id`,
    [
      input.tenantId,
      token,
      input.displayName,
      input.programme,
      input.campus,
      input.language,
      input.source,
      ownerId,
      maskedPhone,
      maskedEmail,
      last4Hint,
      lastChannel,
    ],
  );
  const leadId = inserted.rows[0]?.id;
  if (leadId === undefined) {
    throw new Error('Lead insert did not return an id');
  }

  const encPhone = encryptPii(normalizedPhone, input.keyring);
  const encEmail = encryptPii(input.email.trim().toLowerCase(), input.keyring);

  await client.query(
    `INSERT INTO pii_vault (tenant_id, lead_id, kind, slot, key_version, ciphertext, blind_hash, last4_hint)
     VALUES ($1, $2, 'phone', 'primary', $3, $4, $5, $6)`,
    [input.tenantId, leadId, encPhone.keyVersion, encPhone.ciphertext, dedupe.phoneHash, last4Hint],
  );
  if (dedupe.emailHash !== null) {
    await client.query(
      `INSERT INTO pii_vault (tenant_id, lead_id, kind, slot, key_version, ciphertext, blind_hash, last4_hint)
       VALUES ($1, $2, 'email', 'primary', $3, $4, $5, NULL)`,
      [input.tenantId, leadId, encEmail.keyVersion, encEmail.ciphertext, dedupe.emailHash],
    );
  }
  await client.query(
    `INSERT INTO consent_records (tenant_id, lead_id, enquiry, promo, recording, is_minor, opted_out, notice_version)
     VALUES ($1, $2, true, false, false, false, false, $3)`,
    [input.tenantId, leadId, input.noticeVersion],
  );
  await client.query(
    `INSERT INTO lead_attributions (tenant_id, lead_id, source, campaign)
     VALUES ($1, $2, $3, $4)`,
    [input.tenantId, leadId, input.source, input.campaign ?? null],
  );

  return { status: 'created', token, leadId, maskedPhone };
}

export interface LeadWebhookRoutesOptions {
  defaultTenantId: string;
  webhookSecret: string;
  keyring: EncryptionKeyring;
  hmacKey: KeyMaterial;
}

const VALID_SOURCES = new Set<LeadSource>([
  'Meta Ads',
  'Google Ads',
  'Shiksha',
  'Collegedunia',
  'Walk-In QR',
  'Missed Call',
  'Website Chat',
]);

export const leadWebhookRoutes: FastifyPluginAsync<LeadWebhookRoutesOptions> = async (
  fastify,
  options,
) => {
  fastify.post('/api/v1/webhooks/leads/:source', async (request, reply) => {
    const rawBody = JSON.stringify(request.body ?? {});
    const sigHeader = request.headers['x-webhook-signature'];
    const signature = Array.isArray(sigHeader) ? sigHeader[0] : sigHeader;

    if (!verifyWebhookSignature(rawBody, signature, options.webhookSecret)) {
      throw new ProblemError(401, 'invalid-webhook-signature', 'Webhook signature verification failed.');
    }

    const rawSource = decodeURIComponent((request.params as { source: string }).source);
    if (!VALID_SOURCES.has(rawSource as LeadSource)) {
      throw new ProblemError(422, 'invalid-lead-source', 'Unsupported lead source.');
    }
    const payload = webhookLeadSchema.parse(request.body);

    const outcome = await fastify.withTenantTx({ tenantId: options.defaultTenantId }, (client) =>
      ingestLead(client, {
        tenantId: options.defaultTenantId,
        source: rawSource as LeadSource,
        displayName: payload.displayName,
        programme: payload.programme,
        campus: payload.campus,
        language: payload.language,
        phone: payload.phone,
        email: payload.email,
        campaign: payload.campaign,
        noticeVersion: payload.noticeVersion,
        keyring: options.keyring,
        hmacKey: options.hmacKey,
      }),
    );

    return reply.code(202).send({
      accepted: true,
      status: outcome.status,
      maskedPhone: outcome.maskedPhone,
    });
  });
};
