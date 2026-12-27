import type { PoolClient } from 'pg';

export async function runStuckLeadSweep(
  client: PoolClient,
  tenantId: string,
  now: Date = new Date(),
): Promise<{ stuck24h: number; stuck48h: number }> {
  const result = await client.query<{ stuck_24h?: number; stuck_48h?: number; count?: number }>(
    `SELECT count(*) FILTER (WHERE last_activity_at <= $2::timestamptz - interval '24 hours')::int AS stuck_24h,
            count(*) FILTER (WHERE last_activity_at <= $2::timestamptz - interval '48 hours')::int AS stuck_48h
       FROM leads
      WHERE tenant_id = $1
        AND lifecycle_state = 'active'
        AND stage NOT IN ('enrolled', 'lost')`,
    [tenantId, now],
  );
  const row = result.rows[0];
  return {
    stuck24h: Number(row?.stuck_24h ?? 0),
    stuck48h: Number(row?.stuck_48h ?? 0),
  };
}
