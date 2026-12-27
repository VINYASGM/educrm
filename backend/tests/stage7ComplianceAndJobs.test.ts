import type { PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import {
  initiateRule8Erasure,
  optOutLeadCrossChannel,
} from '../src/modules/dpdp/dpdpService.js';
import { runDpdpPurge } from '../src/jobs/dpdpPurge.js';
import { runCatchUpJobs } from '../src/jobs/catchUpScheduler.js';
import { createWaCoalescer } from '../src/modules/messaging/waCoalescer.js';
import { createTenantEventBus } from '../src/modules/stream/eventBus.js';
import { getCpaFunnel, getStuckLeadRadar } from '../src/modules/analytics/analyticsService.js';
import type { AuthContext } from '../src/plugins/authContext.js';
import { ProblemError } from '../src/lib/errors.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const DPO_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const RIYA_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const LEAD_ID = '12345678-1234-4234-8234-123456789012';
const HASH_PHONE = 'a'.repeat(64);
const HASH_EMAIL = 'b'.repeat(64);

const dpoAuth: AuthContext = {
  sessionId: 'sess-dpo',
  tenantId: TENANT_ID,
  userId: DPO_ID,
  userName: 'Arjun Verma',
  role: 'dpo',
  pod: null,
  deviceId: 'dev-dpo',
  workstationId: 'BLR-SEC-01',
  postureState: 'verified',
  ipMasked: '103.21.•••.42',
};

const counsellorAuth: AuthContext = {
  ...dpoAuth,
  userId: RIYA_ID,
  userName: 'Riya Sharma',
  role: 'counsellor',
  pod: 'Pod A',
};

describe('DPDP Rule 8(3) and suppression', () => {
  it('syncs cross-channel opt-out, hashes contacts into suppression_blocklist, and audits', async () => {
    const queries: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('FROM leads l')) {
          return {
            rows: [
              {
                id: LEAD_ID,
                tenant_id: TENANT_ID,
                token: 'tok_2c90ee',
                display_name: 'Venkatraman Iyer',
                owner_id: RIYA_ID,
                owner_pod: 'Pod A',
                lifecycle_state: 'active',
                phone_last4_hint: '4490',
              },
            ],
            rowCount: 1,
          };
        }
        if (sql.includes('FROM pii_vault')) {
          return {
            rows: [{ blind_hash: HASH_PHONE }, { blind_hash: HASH_EMAIL }],
            rowCount: 2,
          };
        }
        if (sql.includes('INSERT INTO audit_log')) return { rows: [{ id: 'aud-1' }], rowCount: 1 };
        return { rows: [], rowCount: 1 };
      }),
    } as unknown as PoolClient;

    const res = await optOutLeadCrossChannel(client, counsellorAuth, 'tok_2c90ee');
    expect(res).toEqual({
      token: 'tok_2c90ee',
      optedOut: true,
      suppressedHashCount: 2,
    });
    expect(queries.some((s) => s.includes('INSERT INTO consent_records'))).toBe(true);
    expect(queries.some((s) => s.includes('INSERT INTO suppression_blocklist'))).toBe(true);
    expect(queries.some((s) => s.includes('INSERT INTO audit_log'))).toBe(true);
  });

  it('requires dpo role for erasure, moves lead to Quarantined, and sets purge_due_at to Day +366', async () => {
    const now = new Date('2026-12-26T12:00:00.000Z');
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM leads l')) {
          return {
            rows: [
              {
                id: LEAD_ID,
                tenant_id: TENANT_ID,
                token: 'tok_2c90ee',
                display_name: 'Venkatraman Iyer',
                owner_id: RIYA_ID,
                owner_pod: 'Pod A',
                lifecycle_state: 'active',
                phone_last4_hint: '4490',
              },
            ],
            rowCount: 1,
          };
        }
        if (sql.includes('FROM pii_vault')) return { rows: [{ blind_hash: HASH_PHONE }], rowCount: 1 };
        if (sql.includes('INSERT INTO dpdp_ledger')) return { rows: [{ id: 'dp-99' }], rowCount: 1 };
        if (sql.includes('INSERT INTO audit_log')) return { rows: [{ id: 'aud-1' }], rowCount: 1 };
        return { rows: [], rowCount: 1 };
      }),
    } as unknown as PoolClient;

    const denied = await initiateRule8Erasure(client, counsellorAuth, { token: 'tok_2c90ee', now }).catch((e: unknown) => e);
    expect(denied).toBeInstanceOf(ProblemError);
    expect((denied as ProblemError).status).toBe(403);

    const erased = await initiateRule8Erasure(client, dpoAuth, { token: 'tok_2c90ee', now });
    expect(erased.state).toBe('Quarantined');
    expect(erased.suppressedHashCount).toBe(1);
    const diffDays = Math.round((erased.purgeDueAt.getTime() - now.getTime()) / 86_400_000);
    expect(diffDays).toBe(366);
  });

  it('shreds pii_vault ciphertext on Day 366 purge while leaving audit_log untouched', async () => {
    const queries: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('FROM dpdp_ledger')) {
          return { rows: [{ id: 'dp-1', lead_id: LEAD_ID, lead_token: 'tok_2c90ee' }], rowCount: 1 };
        }
        if (sql.includes('UPDATE pii_vault')) return { rows: [], rowCount: 2 };
        return { rows: [], rowCount: 1 };
      }),
    } as unknown as PoolClient;

    const purged = await runDpdpPurge(client, TENANT_ID, new Date('2028-01-01T00:00:00.000Z'));
    expect(purged).toEqual({ purgedRecords: 1, shreddedVaultRows: 2 });
    expect(queries.some((s) => s.includes('ciphertext = NULL'))).toBe(true);
    expect(queries.some((s) => s.toLowerCase().includes('delete from audit_log'))).toBe(false);
  });
});

describe('catchUpScheduler, eventBus, and zero-PII analytics', () => {
  it('runs all idempotent catch-up sweeps cleanly twice', async () => {
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM dpdp_ledger')) return { rows: [], rowCount: 0 };
        return { rows: [{ count: 0 }], rowCount: 0 };
      }),
    } as unknown as PoolClient;
    const coalescer = createWaCoalescer();
    const run1 = await runCatchUpJobs(client, { tenantId: TENANT_ID, coalescer });
    const run2 = await runCatchUpJobs(client, { tenantId: TENANT_ID, coalescer });
    expect(run1).toEqual(run2);
    expect(run1.dpdpPurge.purgedRecords).toBe(0);
  });

  it('scopes SSE eventBus delivery strictly by tenant, role, and target user', () => {
    const bus = createTenantEventBus();
    const receivedA: unknown[] = [];
    const receivedB: unknown[] = [];
    const receivedDpo: unknown[] = [];

    const unsubA = bus.subscribe({ tenantId: TENANT_ID, userId: RIYA_ID, role: 'counsellor' }, (e) => receivedA.push(e));
    const unsubB = bus.subscribe({ tenantId: 'other-tenant', userId: RIYA_ID, role: 'counsellor' }, (e) => receivedB.push(e));
    const unsubDpo = bus.subscribe({ tenantId: TENANT_ID, userId: DPO_ID, role: 'dpo' }, (e) => receivedDpo.push(e));

    bus.publish({ tenantId: TENANT_ID, roles: ['dpo'], type: 'ueba.alert', data: { id: 'ue-1' } });
    expect(receivedA).toHaveLength(0);
    expect(receivedB).toHaveLength(0);
    expect(receivedDpo).toHaveLength(1);

    unsubA();
    unsubB();
    unsubDpo();
  });

  it('returns aggregate-only CPA funnel and opaque-token stuck radar with zero PII', async () => {
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM leads') && sql.includes('GROUP BY')) {
          return {
            rows: [{ source: 'Meta Ads', leads: 10, contacted: 8, enrolled: 2, spend_inr: '4000.00' }],
          };
        }
        return {
          rows: [
            {
              token: 'tok_6f09cc',
              display_name: 'Megha Chatterjee',
              stage: 'contacted',
              hours_untouched: 51,
              owner_name: 'Kavya Iyer',
            },
          ],
        };
      }),
    } as unknown as PoolClient;

    const cpa = await getCpaFunnel(client, TENANT_ID);
    const stuck = await getStuckLeadRadar(client, TENANT_ID);
    expect(cpa[0]).toEqual({ source: 'Meta Ads', leads: 10, contacted: 8, enrolled: 2, spendInr: 4000 });
    expect(stuck[0]?.token).toBe('tok_6f09cc');
    expect(JSON.stringify(stuck)).not.toContain('phone');
  });
});
