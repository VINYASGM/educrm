import type { PoolClient } from 'pg';

export async function getPodPulse(client: PoolClient, tenantId: string) {
  const result = await client.query<{
    id: string;
    name: string;
    active_leads: number;
    sla_breaches: number;
  }>(
    `SELECT u.id,
            u.name,
            count(l.id) FILTER (WHERE l.lifecycle_state = 'active' AND l.stage NOT IN ('enrolled', 'lost'))::int AS active_leads,
            count(l.id) FILTER (WHERE l.lifecycle_state = 'active' AND l.sla_breached = true)::int AS sla_breaches
       FROM users u
       LEFT JOIN leads l ON l.owner_id = u.id AND l.tenant_id = u.tenant_id
      WHERE u.tenant_id = $1 AND u.role = 'counsellor'
      GROUP BY u.id, u.name
      ORDER BY u.name ASC`,
    [tenantId],
  );
  return result.rows.map((row) => ({
    id: row.id,
    name: row.name,
    activeLeads: Number(row.active_leads),
    slaBreaches: Number(row.sla_breaches),
  }));
}

export async function getCpaFunnel(client: PoolClient, tenantId: string) {
  const result = await client.query<{
    source: string;
    leads: number;
    contacted: number;
    enrolled: number;
    spend_inr: string;
  }>(
    `SELECT l.source,
            count(DISTINCT l.id)::int AS leads,
            count(DISTINCT l.id) FILTER (WHERE l.stage <> 'new')::int AS contacted,
            count(DISTINCT l.id) FILTER (WHERE l.stage = 'enrolled')::int AS enrolled,
            COALESCE(sum(a.spend_inr), 0)::text AS spend_inr
       FROM leads l
       LEFT JOIN lead_attributions a ON a.lead_id = l.id AND a.tenant_id = l.tenant_id
      WHERE l.tenant_id = $1
      GROUP BY l.source
      ORDER BY leads DESC`,
    [tenantId],
  );
  return result.rows.map((row) => ({
    source: row.source,
    leads: Number(row.leads),
    contacted: Number(row.contacted),
    enrolled: Number(row.enrolled),
    spendInr: Number(row.spend_inr),
  }));
}

export async function getStuckLeadRadar(
  client: PoolClient,
  tenantId: string,
  minHours = 24,
) {
  const result = await client.query<{
    token: string;
    display_name: string;
    stage: string;
    hours_untouched: number;
    owner_name: string;
  }>(
    `SELECT l.token,
            l.display_name,
            l.stage,
            floor(extract(epoch FROM (now() - l.last_activity_at)) / 3600)::int AS hours_untouched,
            u.name AS owner_name
       FROM leads l
       JOIN users u ON u.id = l.owner_id AND u.tenant_id = l.tenant_id
      WHERE l.tenant_id = $1
        AND l.lifecycle_state = 'active'
        AND l.stage NOT IN ('enrolled', 'lost')
        AND l.last_activity_at <= now() - ($2::int * interval '1 hour')
      ORDER BY l.last_activity_at ASC
      LIMIT 50`,
    [tenantId, minHours],
  );
  return result.rows.map((row) => ({
    token: row.token,
    displayName: row.display_name,
    stage: row.stage,
    hoursUntouched: Number(row.hours_untouched),
    ownerName: row.owner_name,
  }));
}
