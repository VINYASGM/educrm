import { createHash } from 'node:crypto';
import type { Pool as PgPool, PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { decryptPii, type EncryptionKeyring } from '../src/lib/crypto.js';
import { canonicalizeJson } from '../src/lib/idempotency.js';
import { findRawPiiLeaks } from '../src/lib/masking.js';
import {
  buildSeedDataset,
  GENESIS_AUDIT_HASH,
  seedDatabase,
} from '../src/db/seed.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const PII_KEY = Buffer.alloc(32, 0x11).toString('base64');
const HMAC_KEY = Buffer.alloc(32, 0x22).toString('base64');
const KEYRING: EncryptionKeyring = {
  activeKeyVersion: '1',
  keys: { '1': PII_KEY },
};
const FIXED_NOW = new Date('2026-12-26T12:00:00.000Z');

describe('buildSeedDataset', () => {
  it('produces deterministic UUIDs, demo flags, and fixture parity across runs', () => {
    const first = buildSeedDataset({
      tenantId: TENANT_ID,
      keyring: KEYRING,
      hmacKey: HMAC_KEY,
      now: FIXED_NOW,
    });
    const second = buildSeedDataset({
      tenantId: TENANT_ID,
      keyring: KEYRING,
      hmacKey: HMAC_KEY,
      now: FIXED_NOW,
    });

    expect(first.tenant.isDemoData).toBe(true);
    expect(first.users).toHaveLength(7);
    expect(first.leads).toHaveLength(9);
    expect(first.devices).toHaveLength(4);
    expect(first.channelEvents).toHaveLength(11);
    expect(first.waTemplates).toHaveLength(3);
    expect(first.dltTemplates).toHaveLength(2);
    expect(first.knowledgeSnippets).toHaveLength(3);
    expect(first.calendarSlots).toHaveLength(3);
    expect(first.dpdpLedger).toHaveLength(3);
    expect(first.uebaAlerts).toHaveLength(1);
    expect(first.auditLog).toHaveLength(3);
    expect(first.suppressionBlocklist).toHaveLength(3);

    expect(first.leads.map((l) => l.id)).toEqual(second.leads.map((l) => l.id));
    expect(first.users.map((u) => u.id)).toEqual(second.users.map((u) => u.id));
    expect(first.auditLog.map((a) => a.id)).toEqual(second.auditLog.map((a) => a.id));
    expect(first.leads.every((l) => l.isDemoData)).toBe(true);

    const quarantined = first.leads.find((l) => l.token === 'tok_2c90ee');
    expect(quarantined?.lifecycleState).toBe('quarantined');
    const purgedLedger = first.dpdpLedger.find((r) => r.state === 'Purged');
    expect(purgedLedger?.purgedAt).toBeInstanceOf(Date);
  });

  it('encrypts raw synthetic PII strictly inside piiVault and leaks zero raw values to display tables', () => {
    const dataset = buildSeedDataset({
      tenantId: TENANT_ID,
      keyring: KEYRING,
      hmacKey: HMAC_KEY,
      now: FIXED_NOW,
    });

    expect(dataset.piiVault.length).toBeGreaterThanOrEqual(dataset.leads.length * 2);

    const decryptedPhonesAndEmails: string[] = [];
    for (const row of dataset.piiVault) {
      expect(row.ciphertext).toBeTruthy();
      expect(row.blindHash).toMatch(/^[0-9a-f]{64}$/);
      const plaintext = decryptPii(
        { keyVersion: row.keyVersion, ciphertext: row.ciphertext as string },
        KEYRING,
      );
      decryptedPhonesAndEmails.push(plaintext);
      if (row.kind === 'phone') {
        expect(plaintext).toMatch(/^\+91\d{10}$/);
        expect(row.last4Hint).toBe(plaintext.slice(-4));
      }
      if (row.kind === 'email') {
        expect(plaintext).toContain('@');
      }
    }

    const canaries = decryptedPhonesAndEmails.map((val) => val.replace(/^\+91/, ''));
    const displayTables = {
      leads: dataset.leads,
      households: dataset.households,
      docChecklist: dataset.docChecklist,
      channelEvents: dataset.channelEvents,
      dpdpLedger: dataset.dpdpLedger,
      uebaAlerts: dataset.uebaAlerts,
      auditLog: dataset.auditLog,
      calendarSlots: dataset.calendarSlots,
      suppressionBlocklist: dataset.suppressionBlocklist,
    };

    expect(findRawPiiLeaks(displayTables, canaries)).toEqual([]);
  });

  it('builds a valid genesis-to-latest SHA-256 hash chain for audit_log entries', () => {
    const dataset = buildSeedDataset({
      tenantId: TENANT_ID,
      keyring: KEYRING,
      hmacKey: HMAC_KEY,
      now: FIXED_NOW,
    });

    let expectedPrev = GENESIS_AUDIT_HASH;
    dataset.auditLog.forEach((entry, index) => {
      expect(entry.seq).toBe(index + 1);
      expect(entry.prevHash).toBe(expectedPrev);
      expect(entry.entryHash).toMatch(/^[0-9a-f]{64}$/);

      const payload = canonicalizeJson({
        tenantId: entry.tenantId,
        seq: entry.seq,
        actorUserId: entry.actorUserId,
        actorName: entry.actorName,
        actorRole: entry.actorRole,
        workstationId: entry.workstationId,
        action: entry.action,
        leadToken: entry.leadToken,
        summary: entry.summary,
        severity: entry.severity,
        occurredAt: entry.occurredAt.toISOString(),
      });
      const recomputed = createHash('sha256')
        .update(`${entry.prevHash}:${payload}`, 'utf8')
        .digest('hex');
      expect(entry.entryHash).toBe(recomputed);
      expectedPrev = entry.entryHash;
    });
  });

  it('executes all inserts inside a tenant-scoped transaction using ON CONFLICT DO NOTHING', async () => {
    const queries: string[] = [];
    const query = vi.fn(async (sql: string) => {
      queries.push(sql);
      return { rows: [], rowCount: 1 };
    });
    const release = vi.fn();
    const client = { query, release } as unknown as PoolClient;
    const pool = { connect: vi.fn(async () => client) } as unknown as PgPool;

    const summary = await seedDatabase(pool, {
      tenantId: TENANT_ID,
      keyring: KEYRING,
      hmacKey: HMAC_KEY,
      now: FIXED_NOW,
    });

    expect(summary.tenantId).toBe(TENANT_ID);
    expect(summary.leads).toBe(9);
    expect(summary.users).toBe(7);
    expect(queries[0]).toBe('BEGIN');
    expect(queries[1]).toBe("SELECT set_config('app.tenant_id', $1, true)");
    expect(queries[queries.length - 1]).toBe('COMMIT');

    const inserts = queries.filter((sql) => sql.trimStart().toUpperCase().startsWith('INSERT INTO'));
    expect(inserts.length).toBeGreaterThanOrEqual(15);
    for (const sql of inserts) {
      expect(sql.toUpperCase()).toContain('ON CONFLICT');
      expect(sql.toUpperCase()).toContain('DO NOTHING');
    }
    expect(release).toHaveBeenCalledTimes(1);
  });
});
