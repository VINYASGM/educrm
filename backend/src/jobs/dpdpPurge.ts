import type { PoolClient } from 'pg';

export async function runDpdpPurge(
  client: PoolClient,
  tenantId: string,
  now: Date = new Date(),
): Promise<{ purgedRecords: number; shreddedVaultRows: number }> {
  const due = await client.query<{ id: string; lead_id: string | null; lead_token: string }>(
    `SELECT id, lead_id, lead_token
       FROM dpdp_ledger
      WHERE tenant_id = $1
        AND state = 'Quarantined'
        AND purge_due_at <= $2`,
    [tenantId, now],
  );

  let shreddedVaultRows = 0;
  for (const row of due.rows) {
    if (row.lead_id !== null) {
      const shredded = await client.query(
        `UPDATE pii_vault
            SET ciphertext = NULL,
                purged_at = $3,
                updated_at = now()
          WHERE tenant_id = $1
            AND lead_id = $2
            AND purged_at IS NULL`,
        [tenantId, row.lead_id, now],
      );
      shreddedVaultRows += shredded.rowCount ?? 0;

      await client.query(
        `UPDATE leads
            SET lifecycle_state = 'purged',
                version = version + 1,
                updated_at = now()
          WHERE tenant_id = $1 AND id = $2`,
        [tenantId, row.lead_id],
      );
    }

    await client.query(
      `UPDATE dpdp_ledger
          SET state = 'Purged',
              purged_at = $3,
              updated_at = now()
        WHERE tenant_id = $1 AND id = $2`,
      [tenantId, row.id, now],
    );
  }

  return {
    purgedRecords: due.rows.length,
    shreddedVaultRows,
  };
}
