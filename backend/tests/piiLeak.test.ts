import type { Pool as PgPool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { encryptPii } from '../src/lib/crypto.js';
import { findRawPiiLeaks } from '../src/lib/masking.js';
import { hashSecretToken } from '../src/plugins/csrf.js';
import { SESSION_COOKIE_NAME } from '../src/plugins/authContext.js';
import { loadEnv } from '../src/config/env.js';
import { validEnv } from './helpers/envFixture.js';

const CANARY_PHONE = '9876544821';
const CANARY_EMAIL = 'aarav.canary@gmail.com';
const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const DPO_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SESSION_TOKEN = 'canary-session-token-1234567890';
const CSRF_TOKEN = 'canary-csrf-token-1234567890';

describe('zero-PII canary leak audit', () => {
  it('never emits canary raw phone or email across any API response', async () => {
    const env = loadEnv(validEnv({ DEFAULT_TENANT_ID: TENANT_ID }));
    const encryptedPhone = encryptPii(`+91${CANARY_PHONE}`, {
      activeKeyVersion: '1',
      keys: { '1': env.piiEncryptionKey },
    });
    const encryptedEmail = encryptPii(CANARY_EMAIL, {
      activeKeyVersion: '1',
      keys: { '1': env.piiEncryptionKey },
    });
    // Ensure canary exists only as ciphertext inside simulated pii_vault
    expect(encryptedPhone.ciphertext).not.toContain(CANARY_PHONE);
    expect(encryptedEmail.ciphertext).not.toContain(CANARY_EMAIL);

    const future = new Date(Date.now() + 8 * 3_600_000);
    const query = vi.fn(async (sql: string) => {
      const norm = sql.replace(/\s+/g, ' ').trim();
      if (norm.includes('FROM sessions s')) {
        return {
          rows: [
            {
              session_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
              tenant_id: TENANT_ID,
              user_id: DPO_ID,
              user_name: 'Arjun Verma',
              role: 'dpo',
              pod: null,
              device_id: '11111111-2222-4333-8444-555555555555',
              workstation_label: 'BLR-SEC-01',
              device_status: 'active',
              user_is_active: true,
              csrf_hash: hashSecretToken(CSRF_TOKEN),
              posture_state: 'verified',
              ip_masked: '103.21.•••.42',
              expires_at: future,
              revoked_at: null,
            },
          ],
          rowCount: 1,
        };
      }
      if (norm.includes('FROM users u') && !norm.includes('GROUP BY')) {
        return { rows: [{ id: DPO_ID, active_leads: 0, capacity_cap: 60, is_active: true, buddy_user_id: null }], rowCount: 1 };
      }
      if (norm.includes('FROM leads l') && norm.includes('last_activity_at <=')) {
        return {
          rows: [{ token: 'tok_8f2a9c', display_name: 'Aarav K.', stage: 'new', hours_untouched: 50, owner_name: 'Riya Sharma' }],
        };
      }
      if (norm.includes('FROM leads l')) {
        return {
          rows: [
            {
              id: '12345678-1234-4234-8234-123456789012',
              tenant_id: TENANT_ID,
              token: 'tok_8f2a9c',
              display_name: 'Aarav Kulkarni',
              programme: 'Online MBA',
              campus: 'Bengaluru (Online)',
              language: 'Hinglish',
              source: 'Meta Ads',
              stage: 'counselling_done',
              owner_id: DPO_ID,
              owner_name: 'Riya Sharma',
              owner_pod: 'Pod A',
              masked_phone: '+91 ••••••4821',
              masked_email: 'a•••@gmail.com',
              phone_last4_hint: '4821',
              has_alternate_contact: false,
              alternate_count: 0,
              last_channel: 'whatsapp',
              last_activity_at: new Date(),
              sla_breached: false,
              missed_call: false,
              lifecycle_state: 'active',
              version: 1,
              is_demo_data: true,
            },
          ],
          rowCount: 1,
        };
      }
      if (norm.includes('FROM dpdp_ledger')) {
        return {
          rows: [
            {
              id: 'dp-1',
              lead_token: 'tok_8f2a9c',
              subject_label: 'Aarav K. (+91 ••••••4821)',
              state: 'Active',
              request_type: 'Notice Issued',
              purge_due_at: new Date('2028-06-30T00:00:00.000Z'),
              sla_due_at: new Date('2027-03-01T00:00:00.000Z'),
              suppressed_hash_count: 0,
            },
          ],
        };
      }
      if (norm.includes('FROM devices d')) {
        return {
          rows: [
            {
              id: 'dev-1',
              label: 'BLR-DESK-14',
              owner_name: 'Riya Sharma',
              passkey_type: 'Hardware WebAuthn',
              ip_masked: '103.21.•••.42',
              last_seen_at: new Date(),
              status: 'active',
            },
          ],
        };
      }
      if (norm.includes('FROM audit_log')) {
        return {
          rows: [
            {
              id: 'aud-1',
              tenant_id: TENANT_ID,
              seq: 1,
              actor_user_id: DPO_ID,
              actor_name: 'Arjun Verma',
              actor_role: 'dpo',
              workstation_id: 'BLR-SEC-01',
              action: 'LEAD_OPENED',
              lead_token: 'tok_8f2a9c',
              summary: 'Opened masked lead profile (tok_8f2a9c).',
              severity: 'info',
              prev_hash: '0'.repeat(64),
              entry_hash: '1'.repeat(64),
              occurred_at: new Date(),
            },
          ],
        };
      }
      if (norm.includes('INSERT INTO leads')) return { rows: [{ id: '12345678-1234-4234-8234-123456789012' }], rowCount: 1 };
      if (norm.includes('INSERT INTO audit_log')) return { rows: [{ id: 'aud-2' }], rowCount: 1 };
      return { rows: [], rowCount: 0 };
    });

    const pool = { connect: vi.fn(async () => ({ query, release: vi.fn() } as unknown as PoolClient)), end: vi.fn() } as unknown as PgPool;
    const app = await buildApp({ env, logger: false, pool, checkDatabase: async () => undefined });
    const headers = { cookie: `${SESSION_COOKIE_NAME}=${SESSION_TOKEN}` };

    const urls = [
      '/api/v1/auth/session',
      '/api/v1/leads',
      '/api/v1/leads/tok_8f2a9c',
      '/api/v1/leads/tok_8f2a9c/events',
      '/api/v1/security/audit',
      '/api/v1/security/dpdp',
      '/api/v1/security/devices',
      '/api/v1/analytics/pulse',
      '/api/v1/analytics/cpa',
      '/api/v1/analytics/stuck',
      '/api/v1/calendar',
    ];

    for (const url of urls) {
      const res = await app.inject({ method: 'GET', url, headers });
      expect(res.statusCode, url).toBe(200);
      expect(findRawPiiLeaks(res.json(), [CANARY_PHONE, CANARY_EMAIL]), url).toEqual([]);
    }

    const walkin = await app.inject({
      method: 'POST',
      url: '/api/v1/walk-in',
      payload: {
        displayName: 'Aarav Canary',
        programme: 'Online MBA',
        phone: CANARY_PHONE,
        email: CANARY_EMAIL,
        consentEnquiry: true,
      },
    });
    expect(walkin.statusCode).toBe(202);
    expect(findRawPiiLeaks(walkin.json(), [CANARY_PHONE, CANARY_EMAIL])).toEqual([]);

    await app.close();
  });
});
