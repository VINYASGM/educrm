import type { FastifyPluginAsync } from 'fastify';
import type { MediaStorageAdapter } from '../../adapters/storage/storageTypes.js';
import { ProblemError } from '../../lib/errors.js';
import { requireAuth } from '../../plugins/authContext.js';
import { withFailClosedAudit } from '../audit/auditService.js';
import { assertLeadAccess } from '../auth/rbac.js';
import { audioPreviewParamsSchema, docPreviewParamsSchema } from './schemas.js';

export interface MediaRoutesOptions {
  storage: MediaStorageAdapter;
}

export const mediaRoutes: FastifyPluginAsync<MediaRoutesOptions> = async (fastify, options) => {
  fastify.get('/api/v1/leads/:token/docs/:docId/preview', async (request, reply) => {
    const auth = requireAuth(request);
    const { token, docId } = docPreviewParamsSchema.parse(request.params);

    const file = await request.withTenantTx(async (client) => {
      const leadRes = await client.query<{
        id: string;
        tenant_id: string;
        owner_id: string;
        owner_pod: string | null;
        lifecycle_state: 'active' | 'quarantined' | 'purged';
      }>(
        `SELECT l.id, l.tenant_id, l.owner_id, u.pod AS owner_pod, l.lifecycle_state
           FROM leads l
           JOIN users u ON u.id = l.owner_id AND u.tenant_id = l.tenant_id
          WHERE l.tenant_id = $1 AND l.token = $2
          LIMIT 1`,
        [auth.tenantId, token],
      );
      const lead = leadRes.rows[0];
      if (lead === undefined) {
        throw new ProblemError(404, 'not-found', 'The requested resource could not be found.');
      }
      assertLeadAccess({
        actor: { tenantId: auth.tenantId, userId: auth.userId, role: auth.role, pod: auth.pod },
        lead: {
          tenantId: lead.tenant_id,
          ownerId: lead.owner_id,
          ownerPod: lead.owner_pod,
          lifecycleState: lead.lifecycle_state,
        },
      });

      const docRes = await client.query<{ id: string; label: string; storage_key: string | null }>(
        `SELECT id, label, storage_key
           FROM doc_checklist
          WHERE tenant_id = $1 AND lead_id = $2 AND id = $3
          LIMIT 1`,
        [auth.tenantId, lead.id, docId],
      );
      const doc = docRes.rows[0];
      if (doc === undefined || doc.storage_key === null) {
        throw new ProblemError(404, 'not-found', 'Document preview not found.');
      }

      return withFailClosedAudit(
        client,
        {
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          actorName: auth.userName,
          actorRole: auth.role,
          workstationId: auth.workstationId,
          action: 'DOC_PREVIEWED',
          leadToken: token,
          summary: `Previewed watermarked document "${doc.label}" (${token}).`,
          severity: 'info',
        },
        () => options.storage.getDocument(doc.storage_key as string),
      );
    });

    return reply
      .header('content-type', file.contentType)
      .header('content-disposition', 'inline')
      .header('cache-control', 'no-store')
      .header('x-content-type-options', 'nosniff')
      .send(file.data);
  });

  fastify.get('/api/v1/leads/:token/events/:eventId/audio', async (request, reply) => {
    const auth = requireAuth(request);
    const { token, eventId } = audioPreviewParamsSchema.parse(request.params);

    const file = await request.withTenantTx(async (client) => {
      const leadRes = await client.query<{
        id: string;
        tenant_id: string;
        owner_id: string;
        owner_pod: string | null;
        lifecycle_state: 'active' | 'quarantined' | 'purged';
      }>(
        `SELECT l.id, l.tenant_id, l.owner_id, u.pod AS owner_pod, l.lifecycle_state
           FROM leads l
           JOIN users u ON u.id = l.owner_id AND u.tenant_id = l.tenant_id
          WHERE l.tenant_id = $1 AND l.token = $2
          LIMIT 1`,
        [auth.tenantId, token],
      );
      const lead = leadRes.rows[0];
      if (lead === undefined) {
        throw new ProblemError(404, 'not-found', 'The requested resource could not be found.');
      }
      assertLeadAccess({
        actor: { tenantId: auth.tenantId, userId: auth.userId, role: auth.role, pod: auth.pod },
        lead: {
          tenantId: lead.tenant_id,
          ownerId: lead.owner_id,
          ownerPod: lead.owner_pod,
          lifecycleState: lead.lifecycle_state,
        },
      });

      const evRes = await client.query<{ id: string; media_key: string | null }>(
        `SELECT id, media_key
           FROM channel_events
          WHERE tenant_id = $1 AND lead_id = $2 AND id = $3
          LIMIT 1`,
        [auth.tenantId, lead.id, eventId],
      );
      const ev = evRes.rows[0];
      if (ev === undefined || ev.media_key === null) {
        throw new ProblemError(404, 'not-found', 'Audio recording not found.');
      }

      return withFailClosedAudit(
        client,
        {
          tenantId: auth.tenantId,
          actorUserId: auth.userId,
          actorName: auth.userName,
          actorRole: auth.role,
          workstationId: auth.workstationId,
          action: 'AUDIO_PLAYED',
          leadToken: token,
          summary: `Streamed call audio (${eventId}) for ${token}.`,
          severity: 'info',
        },
        () => options.storage.getAudio(ev.media_key as string),
      );
    });

    return reply
      .header('content-type', file.contentType)
      .header('content-disposition', 'inline')
      .header('cache-control', 'no-store')
      .header('x-content-type-options', 'nosniff')
      .send(file.data);
  });
};
