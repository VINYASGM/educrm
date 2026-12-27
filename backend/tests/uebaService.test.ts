import type { PoolClient } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import {
  evaluateViewVelocity,
  freezeSessionFromAlert,
} from '../src/modules/audit/uebaService.js';
import { ProblemError } from '../src/lib/errors.js';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const ACTOR_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DPO_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ALERT_ID = '99999999-9999-4999-8999-999999999999';
const SESSION_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

describe('uebaService', () => {
  it('flags distinct lead view bursts within the sliding 5-minute window', () => {
    expect(evaluateViewVelocity({ distinctLeadViews: 10, windowMinutes: 5, threshold: 25 })).toEqual({
      flagged: false,
      viewRate: '10 views / 5 min',
    });

    expect(evaluateViewVelocity({ distinctLeadViews: 25, windowMinutes: 5, threshold: 25 })).toEqual({
      flagged: true,
      viewRate: '25 views / 5 min',
      reason: 'Opened 25 distinct lead profiles in 5 minutes (threshold: 25 / 5 min).',
    });
  });

  it('freezes active sessions for the alerted actor, marks alert frozen, and appends SESSION_FROZEN audit', async () => {
    const queries: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        if (sql.includes('FROM ueba_alerts')) {
          return {
            rows: [
              {
                id: ALERT_ID,
                actor_user_id: ACTOR_ID,
                actor_name: 'Devika Menon',
                workstation_id: 'BLR-DESK-11',
                status: 'open',
              },
            ],
            rowCount: 1,
          };
        }
        if (sql.includes('UPDATE sessions')) {
          return { rows: [{ id: SESSION_ID }], rowCount: 1 };
        }
        if (sql.includes('pg_advisory_xact_lock')) {
          return { rows: [], rowCount: 0 };
        }
        if (sql.includes('SELECT seq, entry_hash')) {
          return { rows: [], rowCount: 0 };
        }
        if (sql.startsWith('INSERT INTO audit_log')) {
          return { rows: [{ id: 'audit-1' }], rowCount: 1 };
        }
        return { rows: [], rowCount: 1 };
      }),
    } as unknown as PoolClient;

    const result = await freezeSessionFromAlert(client, {
      tenantId: TENANT_ID,
      alertId: ALERT_ID,
      actorUserId: DPO_ID,
      actorName: 'Arjun Verma',
      actorRole: 'dpo',
      workstationId: 'BLR-SEC-01',
    });

    expect(result).toEqual({
      alertId: ALERT_ID,
      status: 'frozen',
      revokedSessions: 1,
      frozenSessionId: SESSION_ID,
    });
    expect(queries.some((s) => s.includes('UPDATE sessions'))).toBe(true);
    expect(queries.some((s) => s.includes('UPDATE ueba_alerts'))).toBe(true);
    expect(queries.some((s) => s.includes('INSERT INTO audit_log'))).toBe(true);
  });

  it('returns 404 when UEBA alert does not exist in tenant scope', async () => {
    const client = {
      query: vi.fn(async () => ({ rows: [], rowCount: 0 })),
    } as unknown as PoolClient;

    const err = await freezeSessionFromAlert(client, {
      tenantId: TENANT_ID,
      alertId: ALERT_ID,
      actorUserId: DPO_ID,
      actorName: 'Arjun Verma',
      actorRole: 'dpo',
      workstationId: 'BLR-SEC-01',
    }).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(ProblemError);
    expect((err as ProblemError).status).toBe(404);
  });
});
