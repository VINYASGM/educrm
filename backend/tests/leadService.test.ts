import type { PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import {
  addAlternateContactBlind,
  denyLeadExport,
  getLeadByToken,
  listLeads,
  updateLeadStage,
} from '../src/modules/leads/leadService.js';
import type { AuthContext } from '../src/plugins/authContext.js';
import { ProblemError } from '../src/lib/errors.js';
import type { EncryptionKeyring } from '../src/lib/crypto.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const RIYA_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const KAVYA_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const LEAD_ID = '12345678-1234-4234-8234-123456789012';
const KEYRING: EncryptionKeyring = {
  activeKeyVersion: '1',
  keys: { '1': Buffer.alloc(32, 0x44).toString('base64') },
};
const HMAC_KEY = Buffer.alloc(32, 0x55).toString('base64');

const riyaAuth: AuthContext = {
  sessionId: 'sess-1',
  tenantId: TENANT_ID,
  userId: RIYA_ID,
  userName: 'Riya Sharma',
  role: 'counsellor',
  pod: 'Pod A',
  deviceId: 'dev-1',
  workstationId: 'BLR-DESK-14',
  postureState: 'verified',
  ipMasked: '103.21.•••.42',
};

function makeLeadDbRow(ownerId: string) {
  return {
    id: LEAD_ID,
    tenant_id: TENANT_ID,
    token: 'tok_8f2a9c',
    display_name: 'Aarav Kulkarni',
    programme: 'Online MBA',
    campus: 'Bengaluru (Online)',
    language: 'Hinglish',
    source: 'Meta Ads',
    stage: 'counselling_done',
    owner_id: ownerId,
    owner_name: 'Riya Sharma',
    owner_pod: 'Pod A',
    masked_phone: '+91 ••••••4821',
    masked_email: 'a•••@gmail.com',
    masked_govt_id: 'APAAR ••••-••92',
    phone_last4_hint: '4821',
    has_alternate_contact: false,
    alternate_count: 0,
    last_channel: 'whatsapp',
    last_activity_at: new Date('2026-12-26T11:45:00.000Z'),
    sla_due_at: new Date('2026-12-26T12:45:00.000Z'),
    sla_breached: false,
    missed_call: false,
    wa_window_expires_at: new Date('2026-12-26T13:15:00.000Z'),
    lifecycle_state: 'active',
    version: 2,
    is_demo_data: true,
  };
}

describe('leadService', () => {
  it('lists leads with limit <= 50 and never joins pii_vault', async () => {
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    const client = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        queries.push({ sql, params });
        if (sql.includes('FROM leads l')) {
          return { rows: [makeLeadDbRow(RIYA_ID)], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }),
    } as unknown as PoolClient;

    const result = await listLeads(client, riyaAuth, { limit: 250 });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.maskedPhone).toBe('+91 ••••••4821');
    const selectSql = queries.find((q) => q.sql.includes('FROM leads l'));
    expect(selectSql?.sql.toLowerCase()).not.toContain('pii_vault');
    expect(selectSql?.params).toContain(51);
  });

  it('returns 404 (BOLA) when Counsellor A requests Counsellor B lead', async () => {
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM leads l')) return { rows: [makeLeadDbRow(KAVYA_ID)], rowCount: 1 };
        return { rows: [], rowCount: 0 };
      }),
    } as unknown as PoolClient;

    const err = await getLeadByToken(client, riyaAuth, 'tok_8f2a9c').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProblemError);
    expect((err as ProblemError).status).toBe(404);
  });

  it('rejects stale optimistic version on stage update with 409', async () => {
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM leads l')) return { rows: [makeLeadDbRow(RIYA_ID)], rowCount: 1 };
        if (sql.includes('UPDATE leads')) return { rows: [], rowCount: 0 };
        return { rows: [], rowCount: 0 };
      }),
    } as unknown as PoolClient;

    const err = await updateLeadStage(client, riyaAuth, {
      token: 'tok_8f2a9c',
      stage: 'shortlisted',
      expectedVersion: 1,
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProblemError);
    expect((err as ProblemError).status).toBe(409);
  });

  it('blindly adds alternate contact without echoing full raw phone number', async () => {
    const rawAltPhone = '9876543210';
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM leads l')) return { rows: [makeLeadDbRow(RIYA_ID)], rowCount: 1 };
        if (sql.includes('INSERT INTO pii_vault')) return { rows: [], rowCount: 1 };
        if (sql.includes('UPDATE leads')) return { rows: [{ alternate_count: 1 }], rowCount: 1 };
        if (sql.includes('pg_advisory_xact_lock')) return { rows: [], rowCount: 0 };
        if (sql.includes('SELECT seq, entry_hash')) return { rows: [], rowCount: 0 };
        if (sql.includes('INSERT INTO audit_log')) return { rows: [{ id: 'aud-1' }], rowCount: 1 };
        return { rows: [], rowCount: 0 };
      }),
    } as unknown as PoolClient;

    const res = await addAlternateContactBlind(client, riyaAuth, {
      token: 'tok_8f2a9c',
      rawPhone: rawAltPhone,
      keyring: KEYRING,
      hmacKey: HMAC_KEY,
    });

    expect(res).toEqual({
      token: 'tok_8f2a9c',
      added: true,
      alternateCount: 1,
      last4Hint: '3210',
    });
    expect(JSON.stringify(res)).not.toContain(rawAltPhone);
  });

  it('hard-blocks export with 403 and appends EXPORT_DENIED to audit_log', async () => {
    const queries: Array<{ sql: string; params?: unknown[] }> = [];
    const client = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        queries.push({ sql, params });
        if (sql.includes('INSERT INTO audit_log')) return { rows: [{ id: 'aud-1' }], rowCount: 1 };
        return { rows: [], rowCount: 0 };
      }),
    } as unknown as PoolClient;

    const err = await denyLeadExport(client, riyaAuth).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProblemError);
    expect((err as ProblemError).status).toBe(403);
    expect((err as ProblemError).code).toBe('export-denied');
    const auditInsert = queries.find((q) => q.sql.includes('INSERT INTO audit_log'));
    expect(auditInsert?.params).toContain('EXPORT_DENIED');
  });
});
