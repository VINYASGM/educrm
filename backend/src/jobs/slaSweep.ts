import type { PoolClient } from 'pg';

export async function runSlaSweep(
  client: PoolClient,
  tenantId: string,
  now: Date = new Date(),
): Promise<{ newlyBreached: number }> {
  const result = await client.query(
    `UPDATE leads
        SET sla_breached = true,
            updated_at = now()
      WHERE tenant_id = $1
        AND lifecycle_state = 'active'
        AND sla_breached = false
        AND sla_due_at IS NOT NULL
        AND sla_due_at <= $2`,
    [tenantId, now],
  );
  return { newlyBreached: result.rowCount ?? 0 };
}
