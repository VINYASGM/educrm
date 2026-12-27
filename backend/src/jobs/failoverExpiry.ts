import type { PoolClient } from 'pg';

export async function runFailoverExpiry(
  client: PoolClient,
  tenantId: string,
  now: Date = new Date(),
): Promise<{ expiredPasses: number }> {
  const result = await client.query(
    `UPDATE failover_passes
        SET status = 'expired',
            updated_at = now()
      WHERE tenant_id = $1
        AND status = 'approved'
        AND expires_at <= $2`,
    [tenantId, now],
  );
  return { expiredPasses: result.rowCount ?? 0 };
}
