import type { PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { allocateOwner, type CounsellorCandidate } from '../src/modules/leads/allocationService.js';
import { checkLeadDedupeAndSuppression } from '../src/modules/leads/dedupeService.js';
import { computeBlindIndex } from '../src/lib/crypto.js';
import { ProblemError } from '../src/lib/errors.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const HMAC_KEY = Buffer.alloc(32, 0x33).toString('base64');

describe('allocationService', () => {
  it('picks eligible weighted counsellor below capacity cap', () => {
    const candidates: CounsellorCandidate[] = [
      { userId: 'usr_a', activeLeads: 20, capacityCap: 20, weight: 2, isActive: true, onLeave: false, buddyUserId: null },
      { userId: 'usr_b', activeLeads: 5, capacityCap: 60, weight: 1, isActive: true, onLeave: false, buddyUserId: null },
      { userId: 'usr_c', activeLeads: 5, capacityCap: 60, weight: 2, isActive: true, onLeave: false, buddyUserId: null },
    ];

    // usr_a is at capacity; usr_c has higher weight/load ratio (2/6 vs 1/6)
    expect(allocateOwner(candidates)).toBe('usr_c');
  });

  it('routes away from on-leave counsellor to active buddy when available', () => {
    const candidates: CounsellorCandidate[] = [
      { userId: 'usr_samarth', activeLeads: 0, capacityCap: 60, weight: 1, isActive: true, onLeave: true, buddyUserId: 'usr_riya' },
      { userId: 'usr_riya', activeLeads: 10, capacityCap: 60, weight: 1, isActive: true, onLeave: false, buddyUserId: null },
      { userId: 'usr_kavya', activeLeads: 10, capacityCap: 60, weight: 1, isActive: true, onLeave: false, buddyUserId: null },
    ];

    // usr_samarth's slot routes to buddy usr_riya
    expect(allocateOwner(candidates, { preferredUserId: 'usr_samarth' })).toBe('usr_riya');
  });

  it('fails closed with 503 when no eligible counsellor has capacity', () => {
    const candidates: CounsellorCandidate[] = [
      { userId: 'usr_a', activeLeads: 60, capacityCap: 60, weight: 1, isActive: true, onLeave: false, buddyUserId: null },
      { userId: 'usr_b', activeLeads: 0, capacityCap: 60, weight: 1, isActive: false, onLeave: false, buddyUserId: null },
    ];

    const err = (() => {
      try {
        allocateOwner(candidates);
        return null;
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(ProblemError);
    expect((err as ProblemError).status).toBe(503);
  });
});

describe('dedupeService', () => {
  it('blocks suppressed zombie lead re-imports before checking pii_vault', async () => {
    const phoneHash = computeBlindIndex('phone', '+919876544821', HMAC_KEY);
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM suppression_blocklist')) {
          return { rows: [{ blind_hash: phoneHash, reason: 'dpdp_erasure_sec12' }], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }),
    } as unknown as PoolClient;

    const result = await checkLeadDedupeAndSuppression(client, {
      tenantId: TENANT_ID,
      phone: '98765 44821',
      email: 'aarav.canary@gmail.com',
      hmacKey: HMAC_KEY,
    });

    expect(result).toEqual({
      status: 'suppressed',
      reason: 'dpdp_erasure_sec12',
      matchedHash: phoneHash,
    });
  });

  it('detects existing duplicate lead by blind hash without exposing raw PII', async () => {
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('FROM suppression_blocklist')) return { rows: [], rowCount: 0 };
        if (sql.includes('FROM pii_vault')) {
          return {
            rows: [{ lead_id: 'lead-1', token: 'tok_8f2a9c', lifecycle_state: 'active' }],
            rowCount: 1,
          };
        }
        return { rows: [], rowCount: 0 };
      }),
    } as unknown as PoolClient;

    const result = await checkLeadDedupeAndSuppression(client, {
      tenantId: TENANT_ID,
      phone: '+919876544821',
      email: 'aarav.canary@gmail.com',
      hmacKey: HMAC_KEY,
    });

    expect(result).toEqual({
      status: 'duplicate',
      leadId: 'lead-1',
      token: 'tok_8f2a9c',
      lifecycleState: 'active',
    });
  });

  it('returns clean with blind hashes when neither suppressed nor duplicate', async () => {
    const client = {
      query: vi.fn(async () => ({ rows: [], rowCount: 0 })),
    } as unknown as PoolClient;

    const result = await checkLeadDedupeAndSuppression(client, {
      tenantId: TENANT_ID,
      phone: '+919876544821',
      email: 'aarav.canary@gmail.com',
      hmacKey: HMAC_KEY,
    });

    expect(result.status).toBe('clean');
    if (result.status === 'clean') {
      expect(result.phoneHash).toMatch(/^[0-9a-f]{64}$/);
      expect(result.emailHash).toMatch(/^[0-9a-f]{64}$/);
    }
  });
});
