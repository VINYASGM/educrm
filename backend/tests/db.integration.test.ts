import pg from 'pg';
import type { Pool as PgPool, PoolClient } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../src/db/migrate.js';
import { withTenantTx } from '../src/db/neonClient.js';
import { ProblemError } from '../src/lib/errors.js';
import {
  DEFAULT_IDEMPOTENCY_TTL_MS,
  executeIdempotent,
} from '../src/lib/idempotency.js';

const { Pool } = pg;

function requireTestDatabaseUrl(): string {
  const value = process.env.TEST_DATABASE_URL;
  if (value === undefined || value.trim() === '') {
    throw new Error('TEST_DATABASE_URL must be set to a dedicated PostgreSQL *_test database');
  }
  const url = new URL(value);
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error('TEST_DATABASE_URL must be a postgres:// or postgresql:// URL');
  }
  const databaseName = url.pathname.replace(/^\//, '');
  if (!databaseName.endsWith('_test')) {
    throw new Error(`Refusing to run destructive DB tests against "${databaseName}" (must end with _test)`);
  }
  return value;
}

const TEST_DATABASE_URL = requireTestDatabaseUrl();
const pool: PgPool = new Pool({ connectionString: TEST_DATABASE_URL, max: 2 });

async function resetTestDatabase(): Promise<void> {
  await pool.query('DROP SCHEMA IF EXISTS drizzle CASCADE');
  await pool.query('DROP SCHEMA IF EXISTS public CASCADE');
  await pool.query('CREATE SCHEMA public');
}

async function listPublicTables(): Promise<string[]> {
  const result = await pool.query<{ table_name: string }>(
    `SELECT table_name
       FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
      ORDER BY table_name`,
  );
  return result.rows.map((row) => row.table_name);
}

async function listColumns(): Promise<Record<string, string[]>> {
  const result = await pool.query<{ table_name: string; column_name: string }>(
    `SELECT table_name, column_name
       FROM information_schema.columns
      WHERE table_schema = 'public'
      ORDER BY table_name, ordinal_position`,
  );
  const columns: Record<string, string[]> = {};
  for (const row of result.rows) {
    const current = columns[row.table_name] ?? [];
    current.push(row.column_name);
    columns[row.table_name] = current;
  }
  return columns;
}

const TENANT_A_ID = '11111111-1111-4111-8111-111111111111';
const TENANT_B_ID = '22222222-2222-4222-8222-222222222222';
const USER_A_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const USER_B_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const LEAD_A_ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const LEAD_B_ID = 'bbbbbbbb-0000-4000-8000-000000000002';
const AUDIT_A_ID = 'aaaaaaaa-0000-4000-8000-000000000031';
const AUDIT_B_ID = 'bbbbbbbb-0000-4000-8000-000000000032';

async function expectAppendOnlyError(work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (error) {
    const pgError = error as { code?: string; message?: string };
    expect(pgError.code).toBe('42501');
    expect(pgError.message).toContain('append-only');
    return;
  }
  throw new Error('Expected audit_log mutation to be rejected');
}

async function setupTenantGraph(input: {
  tenantId: string;
  userId: string;
  leadId: string;
  token: string;
  label: string;
}): Promise<void> {
  await withTenantTx(pool, { tenantId: input.tenantId, role: 'dpo' }, async (client) => {
    await client.query('INSERT INTO tenants (id, name) VALUES ($1, $2)', [
      input.tenantId,
      `Tenant ${input.label}`,
    ]);
    await client.query(
      `INSERT INTO users (id, tenant_id, code, name, role)
       VALUES ($1, $2, $3, $4, 'manager')`,
      [input.userId, input.tenantId, `usr_${input.label.toLowerCase()}`, `${input.label} User`],
    );
    await client.query(
      `INSERT INTO leads (
         id, tenant_id, token, display_name, programme, campus, language, source, stage,
         owner_id, masked_phone, masked_email, phone_last4_hint, last_channel, last_activity_at
       ) VALUES ($1, $2, $3, $4, 'Online MBA', 'Bengaluru', 'English', 'Meta Ads', 'new', $5,
         '+91 ••••••1111', 'a•••@example.com', '1111', 'voice', now())`,
      [input.leadId, input.tenantId, input.token, `${input.label} Lead`, input.userId],
    );
  });
}

beforeAll(async () => {
  const role = await pool.query<{ rolsuper: boolean; rolbypassrls: boolean }>(
    `SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`,
  );
  expect(role.rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
});

afterAll(async () => {
  await pool.end();
});

describe('database migrations and core schema', () => {
  beforeEach(async () => {
    await resetTestDatabase();
  });

  it('creates the core tenant and authentication tables', async () => {
    await runMigrations(TEST_DATABASE_URL);

    const tables = await listPublicTables();
    expect(tables).toEqual(
      expect.arrayContaining(['tenants', 'users', 'devices', 'sessions', 'failover_passes']),
    );

    const columns = await listColumns();
    expect(columns.tenants).toEqual(
      expect.arrayContaining([
        'id',
        'name',
        'region',
        'office_ip_cidrs',
        'calling_window_start',
        'calling_window_end',
        'sla_config',
        'is_demo_data',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columns.users).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'code',
        'name',
        'role',
        'pod',
        'workstation_label',
        'is_active',
        'buddy_user_id',
        'capacity_cap',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columns.devices).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'user_id',
        'label',
        'passkey_type',
        'credential_id',
        'public_key',
        'counter',
        'ip_masked',
        'last_seen_at',
        'status',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columns.sessions).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'user_id',
        'device_id',
        'token_hash',
        'csrf_hash',
        'posture_state',
        'ip_masked',
        'expires_at',
        'revoked_at',
        'created_at',
        'last_seen_at',
      ]),
    );
    expect(columns.failover_passes).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'beneficiary_user_id',
        'requester_user_id',
        'approver_user_id',
        'status',
        'reason',
        'starts_at',
        'expires_at',
        'ended_at',
        'created_at',
        'updated_at',
      ]),
    );

    const indexes = await pool.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
    );
    const indexNames = indexes.rows.map((row) => row.indexname);
    expect(indexNames).toEqual(
      expect.arrayContaining(['users_tenant_code_unique', 'sessions_token_hash_unique']),
    );
  });

  it('is idempotent when migrations are applied repeatedly', async () => {
    await runMigrations(TEST_DATABASE_URL);
    await expect(runMigrations(TEST_DATABASE_URL)).resolves.toBeUndefined();

    const tables = await listPublicTables();
    expect(tables).toEqual(expect.arrayContaining(['tenants', 'users', 'devices', 'sessions']));
  });

  it('creates the domain lead, household, PII vault, attribution, and calendar tables', async () => {
    await runMigrations(TEST_DATABASE_URL);

    const tables = await listPublicTables();
    expect(tables).toEqual(
      expect.arrayContaining([
        'leads',
        'pii_vault',
        'households',
        'lead_attributions',
        'calendar_slots',
      ]),
    );

    const columns = await listColumns();
    expect(columns.leads).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'token',
        'display_name',
        'programme',
        'campus',
        'language',
        'source',
        'stage',
        'owner_id',
        'masked_phone',
        'masked_email',
        'masked_govt_id',
        'phone_last4_hint',
        'has_alternate_contact',
        'alternate_count',
        'last_channel',
        'last_activity_at',
        'sla_due_at',
        'sla_breached',
        'missed_call',
        'wa_window_expires_at',
        'next_follow_up_at',
        'lifecycle_state',
        'version',
        'is_demo_data',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columns.pii_vault).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'lead_id',
        'kind',
        'slot',
        'key_version',
        'ciphertext',
        'blind_hash',
        'last4_hint',
        'purged_at',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columns.households).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'lead_id',
        'member_token',
        'member_name',
        'relation',
        'masked_phone',
        'programme',
        'stage',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columns.lead_attributions).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'lead_id',
        'source',
        'campaign',
        'medium',
        'spend_inr',
        'captured_at',
      ]),
    );
    expect(columns.calendar_slots).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'lead_id',
        'owner_id',
        'type',
        'scheduled_for',
        'status',
        'created_at',
        'updated_at',
      ]),
    );

    const indexes = await pool.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
    );
    const indexNames = indexes.rows.map((row) => row.indexname);
    expect(indexNames).toEqual(
      expect.arrayContaining([
        'leads_tenant_token_unique',
        'idx_leads_tenant_stage',
        'idx_leads_tenant_owner',
        'pii_vault_tenant_lead_kind_slot_unique',
        'idx_pii_vault_tenant_blind_hash',
        'idx_calendar_slots_tenant_scheduled_for',
      ]),
    );
  });

  it('creates the consent, DPDP, suppression, audit, and UEBA tables', async () => {
    await runMigrations(TEST_DATABASE_URL);

    const tables = await listPublicTables();
    expect(tables).toEqual(
      expect.arrayContaining([
        'consent_records',
        'dpdp_ledger',
        'suppression_blocklist',
        'audit_log',
        'ueba_alerts',
      ]),
    );

    const columns = await listColumns();
    expect(columns.consent_records).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'lead_id',
        'enquiry',
        'promo',
        'recording',
        'is_minor',
        'opted_out',
        'notice_version',
        'recorded_at',
      ]),
    );
    expect(columns.dpdp_ledger).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'lead_id',
        'lead_token',
        'subject_label',
        'state',
        'request_type',
        'requested_at',
        'sla_due_at',
        'purge_due_at',
        'suppressed_hash_count',
        'purged_at',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columns.suppression_blocklist).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'blind_hash',
        'reason',
        'source_lead_token',
        'created_at',
      ]),
    );
    expect(columns.audit_log).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'seq',
        'actor_user_id',
        'actor_name',
        'actor_role',
        'workstation_id',
        'action',
        'lead_token',
        'summary',
        'severity',
        'prev_hash',
        'entry_hash',
        'occurred_at',
      ]),
    );
    expect(columns.ueba_alerts).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'actor_user_id',
        'actor_name',
        'workstation_id',
        'reason',
        'view_rate',
        'detected_at',
        'status',
        'frozen_session_id',
        'created_at',
        'updated_at',
      ]),
    );

    const indexes = await pool.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
    );
    const indexNames = indexes.rows.map((row) => row.indexname);
    expect(indexNames).toEqual(
      expect.arrayContaining([
        'idx_consent_records_tenant_lead',
        'idx_dpdp_ledger_tenant_state',
        'idx_dpdp_ledger_tenant_purge_due',
        'suppression_blocklist_tenant_hash_unique',
        'audit_log_tenant_seq_unique',
        'idx_audit_log_tenant_occurred_at',
        'idx_ueba_alerts_tenant_status',
      ]),
    );
  });

  it('creates the messaging and operations tables and all 22 tables', async () => {
    await runMigrations(TEST_DATABASE_URL);

    const tables = await listPublicTables();
    expect(tables).toEqual(
      [
        'audit_log',
        'calendar_slots',
        'channel_events',
        'consent_records',
        'devices',
        'dlt_templates',
        'doc_checklist',
        'dpdp_ledger',
        'failover_passes',
        'households',
        'idempotency_keys',
        'knowledge_snippets',
        'lead_attributions',
        'leads',
        'offline_fair_batches',
        'pii_vault',
        'sessions',
        'suppression_blocklist',
        'tenants',
        'ueba_alerts',
        'users',
        'wa_templates',
      ],
    );

    const columns = await listColumns();
    expect(columns.channel_events).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'lead_id',
        'channel',
        'direction',
        'author',
        'body',
        'occurred_at',
        'duration_sec',
        'wa_status',
        'template_name',
        'meta',
        'media_key',
        'created_at',
      ]),
    );
    expect(columns.wa_templates).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'name',
        'category',
        'body',
        'last_used_at',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columns.dlt_templates).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'header',
        'label',
        'body',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columns.doc_checklist).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'lead_id',
        'label',
        'status',
        'uploaded_at',
        'preview_note',
        'storage_key',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columns.knowledge_snippets).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'title',
        'programme',
        'body',
        'source_label',
        'last_verified',
        'verified_by_human',
        'created_at',
        'updated_at',
      ]),
    );
    expect(columns.idempotency_keys).toEqual(
      expect.arrayContaining([
        'tenant_id',
        'scope',
        'key',
        'request_hash',
        'response_status',
        'response_body',
        'created_at',
        'expires_at',
      ]),
    );
    expect(columns.offline_fair_batches).toEqual(
      expect.arrayContaining([
        'id',
        'tenant_id',
        'client_batch_id',
        'device_id',
        'user_id',
        'capture_metadata',
        'item_count',
        'payload_hash',
        'status',
        'processed_at',
        'created_at',
        'updated_at',
      ]),
    );

    const indexes = await pool.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public'`,
    );
    const indexNames = indexes.rows.map((row) => row.indexname);
    expect(indexNames).toEqual(
      expect.arrayContaining([
        'idx_channel_events_tenant_lead_occurred',
        'wa_templates_tenant_name_unique',
        'dlt_templates_tenant_header_label_unique',
        'doc_checklist_tenant_lead_label_unique',
        'knowledge_snippets_tenant_title_unique',
        'idx_idempotency_keys_tenant_expires',
        'offline_fair_batches_tenant_client_batch_unique',
        'idx_offline_fair_batches_tenant_status',
      ]),
    );
  });
});

describe('row-level security and audit immutability', () => {
  beforeEach(async () => {
    await resetTestDatabase();
    await runMigrations(TEST_DATABASE_URL);
  });

  it('forces tenant-isolated RLS policies on all 22 tables', async () => {
    const protection = await pool.query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(
      `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
         FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r'
        ORDER BY c.relname`,
    );
    expect(protection.rows).toHaveLength(22);
    expect(
      protection.rows
        .filter((row) => !row.relrowsecurity || !row.relforcerowsecurity)
        .map((row) => row.relname),
    ).toEqual([]);

    const policies = await pool.query<{
      tablename: string;
      cmd: string;
      qual: string | null;
      with_check: string | null;
    }>(
      `SELECT tablename, cmd, qual, with_check
         FROM pg_policies
        WHERE schemaname = 'public' AND policyname = 'tenant_isolation'
        ORDER BY tablename`,
    );
    expect(policies.rows).toHaveLength(22);
    const policyProblems = policies.rows
      .filter((policy) => {
        const column = policy.tablename === 'tenants' ? 'id' : 'tenant_id';
        const pattern = new RegExp(`\\b${column}\\b\\s*=\\s*app_current_tenant_id\\(\\)`);
        return (
          policy.cmd !== 'ALL' ||
          !pattern.test(policy.qual ?? '') ||
          !pattern.test(policy.with_check ?? '')
        );
      })
      .map((policy) => policy.tablename);
    expect(policyProblems).toEqual([]);

    await setupTenantGraph({
      tenantId: TENANT_A_ID,
      userId: USER_A_ID,
      leadId: LEAD_A_ID,
      token: 'tok_rls_a',
      label: 'A',
    });
    await setupTenantGraph({
      tenantId: TENANT_B_ID,
      userId: USER_B_ID,
      leadId: LEAD_B_ID,
      token: 'tok_rls_b',
      label: 'B',
    });

    const contextA = { tenantId: TENANT_A_ID, role: 'dpo' as const };
    const contextB = { tenantId: TENANT_B_ID, role: 'dpo' as const };

    const tenantAView = await withTenantTx(pool, contextA, async (client) => {
      const tenants = await client.query<{ name: string }>('SELECT name FROM tenants ORDER BY name');
      const users = await client.query<{ name: string }>('SELECT name FROM users ORDER BY name');
      const leads = await client.query<{ token: string }>(
        'SELECT token FROM leads ORDER BY token',
      );
      return {
        tenants: tenants.rows.map((row) => row.name),
        users: users.rows.map((row) => row.name),
        leads: leads.rows.map((row) => row.token),
      };
    });
    expect(tenantAView).toEqual({
      tenants: ['Tenant A'],
      users: ['A User'],
      leads: ['tok_rls_a'],
    });

    const tenantBNames = await withTenantTx(pool, contextB, async (client) => {
      const tenants = await client.query<{ name: string }>('SELECT name FROM tenants ORDER BY name');
      return tenants.rows.map((row) => row.name);
    });
    expect(tenantBNames).toEqual(['Tenant B']);

    const unscoped = await pool.query<{ tenant_count: number; known_lead_count: number }>(
      `SELECT
         (SELECT count(*)::int FROM tenants) AS tenant_count,
         (SELECT count(*)::int FROM leads WHERE token IN ('tok_rls_a', 'tok_rls_b')) AS known_lead_count`,
    );
    expect(unscoped.rows[0]).toEqual({ tenant_count: 0, known_lead_count: 0 });

    const crossUpdates = await withTenantTx(pool, contextA, async (client) => {
      const tenantUpdate = await client.query<{ id: string }>(
        `UPDATE tenants SET name = 'Hacked' WHERE id = $1 RETURNING id`,
        [TENANT_B_ID],
      );
      const leadUpdate = await client.query<{ id: string }>(
        `UPDATE leads SET display_name = 'Hacked' WHERE id = $1 RETURNING id`,
        [LEAD_B_ID],
      );
      return {
        tenantsUpdated: tenantUpdate.rowCount,
        leadsUpdated: leadUpdate.rowCount,
      };
    });
    expect(crossUpdates).toEqual({ tenantsUpdated: 0, leadsUpdated: 0 });

    await expect(
      withTenantTx(pool, contextA, async (client) => {
        await client.query(
          `INSERT INTO users (tenant_id, code, name, role)
           VALUES ($1, 'usr_cross', 'Cross Tenant', 'counsellor')`,
          [TENANT_B_ID],
        );
      }),
    ).rejects.toMatchObject({ code: '42501' });

    await expect(
      withTenantTx(pool, contextA, async (client) => {
        await client.query(
          `INSERT INTO leads (
             tenant_id, token, display_name, programme, campus, language, source, stage,
             owner_id, masked_phone, masked_email, phone_last4_hint, last_channel, last_activity_at
           ) VALUES ($1, 'tok_cross', 'Cross Lead', 'Online MBA', 'Bengaluru', 'English',
             'Meta Ads', 'new', $2, '+91 ••••••0000', 'x•••@example.com', '0000', 'voice', now())`,
          [TENANT_B_ID, USER_B_ID],
        );
      }),
    ).rejects.toMatchObject({ code: '42501' });
  });

  it('rejects updates, deletes, and truncates on audit_log while allowing inserts', async () => {
    await setupTenantGraph({
      tenantId: TENANT_A_ID,
      userId: USER_A_ID,
      leadId: LEAD_A_ID,
      token: 'tok_rls_a',
      label: 'A',
    });
    await setupTenantGraph({
      tenantId: TENANT_B_ID,
      userId: USER_B_ID,
      leadId: LEAD_B_ID,
      token: 'tok_rls_b',
      label: 'B',
    });

    const contextA = { tenantId: TENANT_A_ID, role: 'dpo' as const };
    const contextB = { tenantId: TENANT_B_ID, role: 'dpo' as const };
    const insertAudit = async (
      client: PoolClient,
      id: string,
      tenantId: string,
      summary: string,
    ): Promise<void> => {
      await client.query(
        `INSERT INTO audit_log (
           id, tenant_id, seq, actor_name, actor_role, workstation_id,
           action, lead_token, summary, severity, prev_hash, entry_hash
         ) VALUES ($1, $2, 1, 'Test DPO', 'dpo', 'BLR-SEC-01', 'LEAD_OPENED', 'tok_rls_a', $3, 'info', $4, $5)`,
        [id, tenantId, summary, '0'.repeat(64), 'a'.repeat(64)],
      );
    };

    await withTenantTx(pool, contextA, async (client) => {
      await insertAudit(client, AUDIT_A_ID, TENANT_A_ID, 'Initial audit entry');
    });
    await withTenantTx(pool, contextB, async (client) => {
      await insertAudit(client, AUDIT_B_ID, TENANT_B_ID, 'Other tenant audit entry');
    });

    const visibleAudit = await withTenantTx(pool, contextA, async (client) => {
      const result = await client.query<{ id: string; summary: string }>(
        'SELECT id, summary FROM audit_log ORDER BY seq',
      );
      return result.rows;
    });
    expect(visibleAudit).toEqual([{ id: AUDIT_A_ID, summary: 'Initial audit entry' }]);

    await expectAppendOnlyError(() =>
      withTenantTx(pool, contextA, async (client) => {
        await client.query(`UPDATE audit_log SET summary = 'tampered' WHERE id = $1`, [
          AUDIT_A_ID,
        ]);
      }),
    );
    await expectAppendOnlyError(() =>
      withTenantTx(pool, contextA, async (client) => {
        await client.query('DELETE FROM audit_log WHERE id = $1', [AUDIT_A_ID]);
      }),
    );
    await expectAppendOnlyError(() =>
      withTenantTx(pool, contextA, async (client) => {
        await client.query('TRUNCATE TABLE audit_log');
      }),
    );

    const persisted = await withTenantTx(pool, contextA, async (client) => {
      const result = await client.query<{ id: string; summary: string }>(
        'SELECT id, summary FROM audit_log ORDER BY seq',
      );
      return result.rows;
    });
    expect(persisted).toEqual([{ id: AUDIT_A_ID, summary: 'Initial audit entry' }]);
  });
});

describe('idempotent operations', () => {
  const contextA = { tenantId: TENANT_A_ID, role: 'dpo' as const };
  const contextB = { tenantId: TENANT_B_ID, role: 'dpo' as const };

  beforeEach(async () => {
    await resetTestDatabase();
    await runMigrations(TEST_DATABASE_URL);
  });

  async function setupTenantA(): Promise<void> {
    await setupTenantGraph({
      tenantId: TENANT_A_ID,
      userId: USER_A_ID,
      leadId: LEAD_A_ID,
      token: 'tok_rls_a',
      label: 'A',
    });
  }

  async function setupBothTenants(): Promise<void> {
    await setupTenantA();
    await setupTenantGraph({
      tenantId: TENANT_B_ID,
      userId: USER_B_ID,
      leadId: LEAD_B_ID,
      token: 'tok_rls_b',
      label: 'B',
    });
  }

  it('replays a completed request without rerunning the handler and rejects payload mismatches', async () => {
    await setupTenantA();
    let calls = 0;
    const handler = async () => {
      calls += 1;
      return {
        statusCode: 201,
        body: { id: 'lead_1', nested: { b: 2, a: 1 } },
      };
    };

    const first = await executeIdempotent(
      pool,
      contextA,
      { scope: 'leads.create', key: 'key-1', request: { b: 2, a: 1 } },
      handler,
    );
    expect(first).toEqual({
      statusCode: 201,
      body: { id: 'lead_1', nested: { b: 2, a: 1 } },
      replayed: false,
    });
    expect(calls).toBe(1);

    const replay = await executeIdempotent(
      pool,
      contextA,
      { scope: 'leads.create', key: 'key-1', request: { a: 1, b: 2 } },
      handler,
    );
    expect(replay).toEqual({ ...first, replayed: true });
    expect(calls).toBe(1);

    await expect(
      executeIdempotent(
        pool,
        contextA,
        { scope: 'leads.create', key: 'key-1', request: { a: 1, b: 3 } },
        handler,
      ),
    ).rejects.toMatchObject({ status: 409, code: 'idempotency-key-conflict' });
    expect(calls).toBe(1);

    const stored = await withTenantTx(pool, contextA, async (client) => {
      const result = await client.query<{
        response_status: number;
        response_body: unknown;
        ttl_seconds: number;
      }>(
        `SELECT response_status, response_body,
                EXTRACT(EPOCH FROM (expires_at - created_at))::int AS ttl_seconds
           FROM idempotency_keys
          WHERE scope = $1 AND key = $2`,
        ['leads.create', 'key-1'],
      );
      return result.rows[0];
    });
    expect(stored).toEqual({
      response_status: 201,
      response_body: { id: 'lead_1', nested: { b: 2, a: 1 } },
      ttl_seconds: DEFAULT_IDEMPOTENCY_TTL_MS / 1000,
    });
  });

  it('rolls back the reservation when the handler fails and allows a retry', async () => {
    await setupTenantA();
    let calls = 0;
    const failingHandler = async () => {
      calls += 1;
      throw new Error('handler exploded');
    };

    await expect(
      executeIdempotent(
        pool,
        contextA,
        { scope: 'leads.create', key: 'key-fail', request: { name: 'Aarav' } },
        failingHandler,
      ),
    ).rejects.toThrow('handler exploded');
    expect(calls).toBe(1);

    const afterFailure = await withTenantTx(pool, contextA, async (client) => {
      const result = await client.query<{ count: number }>(
        'SELECT count(*)::int AS count FROM idempotency_keys',
      );
      return result.rows[0]?.count;
    });
    expect(afterFailure).toBe(0);

    const retry = await executeIdempotent(
      pool,
      contextA,
      { scope: 'leads.create', key: 'key-fail', request: { name: 'Aarav' } },
      async () => {
        calls += 1;
        return { statusCode: 201, body: { id: 'lead_2' } };
      },
    );
    expect(retry).toEqual({ statusCode: 201, body: { id: 'lead_2' }, replayed: false });
    expect(calls).toBe(2);

    const replay = await executeIdempotent(
      pool,
      contextA,
      { scope: 'leads.create', key: 'key-fail', request: { name: 'Aarav' } },
      async () => {
        calls += 1;
        return { statusCode: 500, body: { id: 'should_not_run' } };
      },
    );
    expect(replay).toEqual({ statusCode: 201, body: { id: 'lead_2' }, replayed: true });
    expect(calls).toBe(2);
  });

  it('executes a concurrent duplicate only once and replays to the waiter', async () => {
    await setupTenantA();
    let calls = 0;
    let signalStarted: (() => void) | undefined;
    let releaseHandler: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      signalStarted = resolve;
    });
    const handlerGate = new Promise<void>((resolve) => {
      releaseHandler = resolve;
    });
    const handler = async () => {
      calls += 1;
      if (calls === 1) {
        signalStarted?.();
        await handlerGate;
      }
      return { statusCode: 200, body: { call: calls } };
    };

    const firstPromise = executeIdempotent(
      pool,
      contextA,
      { scope: 'leads.create', key: 'key-concurrent', request: { name: 'Ananya' } },
      handler,
    );
    await started;
    const secondPromise = executeIdempotent(
      pool,
      contextA,
      { scope: 'leads.create', key: 'key-concurrent', request: { name: 'Ananya' } },
      handler,
    );
    await new Promise((resolve) => setTimeout(resolve, 75));
    releaseHandler?.();

    const [first, second] = await Promise.all([firstPromise, secondPromise]);
    expect(calls).toBe(1);
    expect(first).toEqual({ statusCode: 200, body: { call: 1 }, replayed: false });
    expect(second).toEqual({ statusCode: 200, body: { call: 1 }, replayed: true });
  });

  it('allows an expired key to be reused and isolates identical keys across tenants', async () => {
    await setupBothTenants();
    let callsA = 0;
    let callsB = 0;
    const handlerA = async () => {
      callsA += 1;
      return { statusCode: 200, body: { tenant: 'A', version: callsA } };
    };
    const handlerB = async () => {
      callsB += 1;
      return { statusCode: 200, body: { tenant: 'B', version: callsB } };
    };

    const firstA = await executeIdempotent(
      pool,
      contextA,
      { scope: 'leads.create', key: 'shared-key', request: { v: 1 } },
      handlerA,
    );
    const firstB = await executeIdempotent(
      pool,
      contextB,
      { scope: 'leads.create', key: 'shared-key', request: { v: 2 } },
      handlerB,
    );
    expect(firstA).toEqual({
      statusCode: 200,
      body: { tenant: 'A', version: 1 },
      replayed: false,
    });
    expect(firstB).toEqual({
      statusCode: 200,
      body: { tenant: 'B', version: 1 },
      replayed: false,
    });
    expect({ callsA, callsB }).toEqual({ callsA: 1, callsB: 1 });

    await withTenantTx(pool, contextA, async (client) => {
      await client.query(
        `UPDATE idempotency_keys
            SET created_at = now() - interval '2 days',
                expires_at = now() - interval '1 day'
          WHERE scope = $1 AND key = $2`,
        ['leads.create', 'shared-key'],
      );
    });

    const expiredRetry = await executeIdempotent(
      pool,
      contextA,
      { scope: 'leads.create', key: 'shared-key', request: { v: 99 } },
      handlerA,
    );
    expect(expiredRetry).toEqual({
      statusCode: 200,
      body: { tenant: 'A', version: 2 },
      replayed: false,
    });
    expect(callsA).toBe(2);

    const replayA = await executeIdempotent(
      pool,
      contextA,
      { scope: 'leads.create', key: 'shared-key', request: { v: 99 } },
      handlerA,
    );
    const replayB = await executeIdempotent(
      pool,
      contextB,
      { scope: 'leads.create', key: 'shared-key', request: { v: 2 } },
      handlerB,
    );
    expect(replayA).toEqual({
      statusCode: 200,
      body: { tenant: 'A', version: 2 },
      replayed: true,
    });
    expect(replayB).toEqual({
      statusCode: 200,
      body: { tenant: 'B', version: 1 },
      replayed: true,
    });
    expect({ callsA, callsB }).toEqual({ callsA: 2, callsB: 1 });
  });

  it('rejects invalid idempotency inputs before calling the handler', async () => {
    let calls = 0;
    const handler = async () => {
      calls += 1;
      return { statusCode: 200, body: { ok: true } };
    };

    await expect(
      executeIdempotent(
        pool,
        contextA,
        { scope: 'leads.create', key: '   ', request: { ok: true } },
        handler,
      ),
    ).rejects.toMatchObject({ status: 400, code: 'invalid-idempotency-key' });

    await expect(
      executeIdempotent(
        pool,
        contextA,
        { scope: 'leads.create', key: 'key-bad-request', request: { value: BigInt(1) } },
        handler,
      ),
    ).rejects.toMatchObject({ status: 400, code: 'invalid-idempotency-request' });

    await expect(
      executeIdempotent(
        pool,
        contextA,
        { scope: 'leads.create', key: 'key-bad-ttl', request: { ok: true }, ttlMs: 0 },
        handler,
      ),
    ).rejects.toMatchObject({ status: 400, code: 'invalid-idempotency-ttl' });

    const caught = await executeIdempotent(
      pool,
      contextA,
      { scope: 'leads.create', key: 'key-bad-ttl', request: { ok: true }, ttlMs: -1 },
      handler,
    ).catch((error: unknown) => error);
    expect(caught).toBeInstanceOf(ProblemError);
    expect(calls).toBe(0);
  });
});
