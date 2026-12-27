import type { PoolClient } from 'pg';

export const WA_TEMPLATE_DECAY_DAYS = 75;
const MS_PER_DAY = 86_400_000;

export async function listWhatsappTemplates(
  client: PoolClient,
  tenantId: string,
  now: Date = new Date(),
) {
  const result = await client.query<{
    id: string;
    name: string;
    category: 'Utility' | 'Marketing' | 'Authentication';
    body: string;
    last_used_at: Date | null;
  }>(
    `SELECT id, name, category, body, last_used_at
       FROM wa_templates
      WHERE tenant_id = $1
      ORDER BY name ASC`,
    [tenantId],
  );

  return result.rows.map((row) => {
    const lastUsed = row.last_used_at instanceof Date ? row.last_used_at : row.last_used_at ? new Date(row.last_used_at) : null;
    const lastUsedDaysAgo = lastUsed ? Math.max(0, Math.floor((now.getTime() - lastUsed.getTime()) / MS_PER_DAY)) : 999;
    return {
      id: row.id,
      name: row.name,
      category: row.category,
      body: row.body,
      lastUsedDaysAgo,
      decayWarning: lastUsedDaysAgo >= WA_TEMPLATE_DECAY_DAYS,
    };
  });
}

export async function listDltTemplates(client: PoolClient, tenantId: string) {
  const result = await client.query<{
    id: string;
    header: string;
    label: string;
    body: string;
  }>(
    `SELECT id, header, label, body
       FROM dlt_templates
      WHERE tenant_id = $1
      ORDER BY label ASC`,
    [tenantId],
  );
  return result.rows;
}
