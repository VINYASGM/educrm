import type { PoolClient } from 'pg';

export async function addHashesToSuppression(
  client: PoolClient,
  input: {
    tenantId: string;
    hashes: readonly string[];
    reason: string;
    sourceLeadToken: string;
  },
): Promise<number> {
  let added = 0;
  for (const blindHash of input.hashes) {
    const res = await client.query(
      `INSERT INTO suppression_blocklist (tenant_id, blind_hash, reason, source_lead_token)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (tenant_id, blind_hash) DO NOTHING`,
      [input.tenantId, blindHash, input.reason, input.sourceLeadToken],
    );
    added += res.rowCount ?? 0;
  }
  return added;
}
