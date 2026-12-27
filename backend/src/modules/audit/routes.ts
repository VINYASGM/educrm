import type { FastifyPluginAsync } from 'fastify';
import { encodeCursor, parsePagination } from '../../lib/pagination.js';
import { requireAuth } from '../../plugins/authContext.js';
import type { AuditAction } from '../../types/domain.js';
import type { UserRole } from '../../types/identity.js';
import { assertRoleAllowed } from '../auth/rbac.js';
import { verifyAuditChain, type AuditChainRow, type AuditSeverity } from './auditService.js';
import { auditListQuerySchema, uebaFreezeParamsSchema } from './schemas.js';
import { freezeSessionFromAlert } from './uebaService.js';

interface AuditDbRow {
  id: string;
  tenant_id: string;
  seq: number;
  actor_user_id: string | null;
  actor_name: string;
  actor_role: UserRole;
  workstation_id: string;
  action: AuditAction;
  lead_token: string | null;
  summary: string;
  severity: AuditSeverity;
  prev_hash: string;
  entry_hash: string;
  occurred_at: Date;
}

interface UebaDbRow {
  id: string;
  actor_name: string;
  workstation_id: string;
  reason: string;
  view_rate: string;
  detected_at: Date;
  status: 'open' | 'frozen' | 'dismissed';
}

function toChainRow(row: AuditDbRow): AuditChainRow {
  return {
    id: row.id,
    tenantId: row.tenant_id,
    seq: row.seq,
    actorUserId: row.actor_user_id,
    actorName: row.actor_name,
    actorRole: row.actor_role,
    workstationId: row.workstation_id,
    action: row.action,
    leadToken: row.lead_token,
    summary: row.summary,
    severity: row.severity,
    prevHash: row.prev_hash,
    entryHash: row.entry_hash,
    occurredAt: row.occurred_at instanceof Date ? row.occurred_at : new Date(row.occurred_at),
  };
}

export const auditRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/v1/security/audit', async (request) => {
    const auth = requireAuth(request);
    assertRoleAllowed(auth.role, ['manager', 'dpo']);

    const query = auditListQuerySchema.parse(request.query);
    const { limit, cursor } = parsePagination(query);

    return request.withTenantTx(async (client) => {
      const params: unknown[] = [auth.tenantId];
      const conditions: string[] = ['tenant_id = $1'];

      if (cursor !== null) {
        params.push(Number(cursor.k));
        conditions.push(`seq < $${params.length}`);
      }
      if (query.action !== undefined) {
        params.push(query.action);
        conditions.push(`action = $${params.length}`);
      }
      if (query.leadToken !== undefined) {
        params.push(query.leadToken);
        conditions.push(`lead_token = $${params.length}`);
      }

      params.push(limit + 1);
      const result = await client.query<AuditDbRow>(
        `SELECT id, tenant_id, seq, actor_user_id, actor_name, actor_role, workstation_id,
                action, lead_token, summary, severity, prev_hash, entry_hash, occurred_at
           FROM audit_log
          WHERE ${conditions.join(' AND ')}
          ORDER BY seq DESC
          LIMIT $${params.length}`,
        params,
      );

      const hasMore = result.rows.length > limit;
      const pageRows = hasMore ? result.rows.slice(0, limit) : result.rows;
      const lastRow = pageRows[pageRows.length - 1];

      return {
        items: pageRows.map((row) => ({
          id: row.id,
          seq: row.seq,
          timestamp: (row.occurred_at instanceof Date ? row.occurred_at : new Date(row.occurred_at)).toISOString(),
          actorName: row.actor_name,
          actorRole: row.actor_role,
          workstationId: row.workstation_id,
          action: row.action,
          leadToken: row.lead_token,
          summary: row.summary,
          severity: row.severity,
        })),
        nextCursor: hasMore && lastRow !== undefined ? encodeCursor({ k: String(lastRow.seq), id: lastRow.id }) : null,
      };
    });
  });

  fastify.get('/api/v1/security/audit/verify', async (request) => {
    const auth = requireAuth(request);
    assertRoleAllowed(auth.role, ['manager', 'dpo']);

    return request.withTenantTx(async (client) => {
      const result = await client.query<AuditDbRow>(
        `SELECT id, tenant_id, seq, actor_user_id, actor_name, actor_role, workstation_id,
                action, lead_token, summary, severity, prev_hash, entry_hash, occurred_at
           FROM audit_log
          WHERE tenant_id = $1
          ORDER BY seq ASC`,
        [auth.tenantId],
      );
      return verifyAuditChain(result.rows.map(toChainRow));
    });
  });

  fastify.get('/api/v1/security/ueba', async (request) => {
    const auth = requireAuth(request);
    assertRoleAllowed(auth.role, ['manager', 'dpo']);

    return request.withTenantTx(async (client) => {
      const result = await client.query<UebaDbRow>(
        `SELECT id, actor_name, workstation_id, reason, view_rate, detected_at, status
           FROM ueba_alerts
          WHERE tenant_id = $1
          ORDER BY detected_at DESC
          LIMIT 50`,
        [auth.tenantId],
      );
      return {
        items: result.rows.map((row) => ({
          id: row.id,
          actorName: row.actor_name,
          workstationId: row.workstation_id,
          reason: row.reason,
          viewRate: row.view_rate,
          detectedAt: (row.detected_at instanceof Date ? row.detected_at : new Date(row.detected_at)).toISOString(),
          status: row.status,
        })),
      };
    });
  });

  fastify.post('/api/v1/security/ueba/:id/freeze', async (request) => {
    const auth = requireAuth(request);
    assertRoleAllowed(auth.role, ['manager', 'dpo']);
    const { id } = uebaFreezeParamsSchema.parse(request.params);

    return request.withTenantTx((client) =>
      freezeSessionFromAlert(client, {
        tenantId: auth.tenantId,
        alertId: id,
        actorUserId: auth.userId,
        actorName: auth.userName,
        actorRole: auth.role,
        workstationId: auth.workstationId,
      }),
    );
  });
};
