import type { PoolClient } from 'pg';
import { computeBlindIndex, type KeyMaterial } from '../../lib/crypto.js';

export interface DedupeCheckInput {
  tenantId: string;
  phone: string;
  email?: string;
  hmacKey: KeyMaterial;
}

export type DedupeCheckResult =
  | { status: 'suppressed'; reason: string; matchedHash: string }
  | { status: 'duplicate'; leadId: string; token: string; lifecycleState: 'active' | 'quarantined' | 'purged' }
  | { status: 'clean'; phoneHash: string; emailHash: string | null };

export async function checkLeadDedupeAndSuppression(
  client: PoolClient,
  input: DedupeCheckInput,
): Promise<DedupeCheckResult> {
  const phoneHash = computeBlindIndex('phone', input.phone, input.hmacKey);
  const emailHash =
    input.email !== undefined && input.email.trim().length > 0
      ? computeBlindIndex('email', input.email, input.hmacKey)
      : null;

  const hashes = emailHash !== null ? [phoneHash, emailHash] : [phoneHash];

  const suppressed = await client.query<{ blind_hash: string; reason: string }>(
    `SELECT blind_hash, reason
       FROM suppression_blocklist
      WHERE tenant_id = $1 AND blind_hash = ANY($2::text[])
      LIMIT 1`,
    [input.tenantId, hashes],
  );
  const suppressionHit = suppressed.rows[0];
  if (suppressionHit !== undefined) {
    return {
      status: 'suppressed',
      reason: suppressionHit.reason,
      matchedHash: suppressionHit.blind_hash,
    };
  }

  const existing = await client.query<{
    lead_id: string;
    token: string;
    lifecycle_state: 'active' | 'quarantined' | 'purged';
  }>(
    `SELECT p.lead_id, l.token, l.lifecycle_state
       FROM pii_vault p
       JOIN leads l ON l.id = p.lead_id AND l.tenant_id = p.tenant_id
      WHERE p.tenant_id = $1
        AND p.blind_hash = ANY($2::text[])
        AND p.purged_at IS NULL
      LIMIT 1`,
    [input.tenantId, hashes],
  );
  const dup = existing.rows[0];
  if (dup !== undefined) {
    return {
      status: 'duplicate',
      leadId: dup.lead_id,
      token: dup.token,
      lifecycleState: dup.lifecycle_state,
    };
  }

  return { status: 'clean', phoneHash, emailHash };
}
