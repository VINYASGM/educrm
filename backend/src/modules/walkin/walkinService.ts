import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { EncryptionKeyring, KeyMaterial } from '../../lib/crypto.js';
import { ProblemError } from '../../lib/errors.js';
import { canonicalizeJson } from '../../lib/idempotency.js';
import { maskPhone } from '../../lib/masking.js';
import { appendAuditEntry } from '../audit/auditService.js';
import { ingestLead } from '../leads/webhookRoutes.js';

export interface WalkinSubmission {
  displayName: string;
  programme: string;
  campus: string;
  language: 'English' | 'Hindi' | 'Kannada' | 'Tamil' | 'Hinglish';
  phone: string;
  email: string;
  noticeVersion: string;
}

export interface WalkinAck {
  received: true;
  maskedPhone: string;
}

export async function recordWalkinNonOracle(
  client: PoolClient,
  input: {
    tenantId: string;
    submission: WalkinSubmission;
    keyring: EncryptionKeyring;
    hmacKey: KeyMaterial;
  },
): Promise<WalkinAck> {
  const maskedPhone = maskPhone(input.submission.phone);
  await ingestLead(client, {
    tenantId: input.tenantId,
    source: 'Walk-In QR',
    displayName: input.submission.displayName,
    programme: input.submission.programme,
    campus: input.submission.campus,
    language: input.submission.language,
    phone: input.submission.phone,
    email: input.submission.email,
    noticeVersion: input.submission.noticeVersion,
    keyring: input.keyring,
    hmacKey: input.hmacKey,
  });

  await appendAuditEntry(client, {
    tenantId: input.tenantId,
    actorUserId: null,
    actorName: 'Desk QR Kiosk',
    actorRole: 'counsellor',
    workstationId: 'WALKIN-QR',
    action: 'WALKIN_CAPTURED',
    leadToken: null,
    summary: `Walk-in kiosk submission received (${maskedPhone}).`,
    severity: 'info',
  });

  // Strictly non-oracle: identical response for created, duplicate, or suppressed entries.
  return { received: true, maskedPhone };
}

export async function processWalkinBatch(
  client: PoolClient,
  input: {
    tenantId: string;
    clientBatchId: string;
    items: readonly WalkinSubmission[];
    keyring: EncryptionKeyring;
    hmacKey: KeyMaterial;
  },
): Promise<{ clientBatchId: string; acceptedCount: number; alreadyProcessed: boolean }> {
  const payloadHash = createHash('sha256')
    .update(canonicalizeJson(input.items), 'utf8')
    .digest('hex');

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO offline_fair_batches (tenant_id, client_batch_id, item_count, payload_hash, status)
     VALUES ($1, $2, $3, $4, 'received')
     ON CONFLICT (tenant_id, client_batch_id) DO NOTHING
     RETURNING id`,
    [input.tenantId, input.clientBatchId, input.items.length, payloadHash],
  );
  if (inserted.rows[0] === undefined) {
    const existing = await client.query<{ payload_hash: string }>(
      `SELECT payload_hash
         FROM offline_fair_batches
        WHERE tenant_id = $1 AND client_batch_id = $2
        LIMIT 1`,
      [input.tenantId, input.clientBatchId],
    );
    const existingHash = existing.rows[0]?.payload_hash;
    if (existingHash !== undefined && existingHash !== payloadHash) {
      throw new ProblemError(
        409,
        'batch-id-conflict',
        'clientBatchId was already used with a different batch payload.',
      );
    }
    return {
      clientBatchId: input.clientBatchId,
      acceptedCount: 0,
      alreadyProcessed: true,
    };
  }

  for (const item of input.items) {
    await recordWalkinNonOracle(client, {
      tenantId: input.tenantId,
      submission: item,
      keyring: input.keyring,
      hmacKey: input.hmacKey,
    });
  }

  await client.query(
    `UPDATE offline_fair_batches
        SET status = 'processed',
            processed_at = now(),
            updated_at = now()
      WHERE tenant_id = $1 AND client_batch_id = $2`,
    [input.tenantId, input.clientBatchId],
  );

  return {
    clientBatchId: input.clientBatchId,
    acceptedCount: input.items.length,
    alreadyProcessed: false,
  };
}
