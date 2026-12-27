import type { FastifyPluginAsync } from 'fastify';
import type { EncryptionKeyring, KeyMaterial } from '../../lib/crypto.js';
import { walkinBatchSchema, walkinIntakeSchema } from './schemas.js';
import { processWalkinBatch, recordWalkinNonOracle } from './walkinService.js';

export interface WalkinRoutesOptions {
  defaultTenantId: string;
  keyring: EncryptionKeyring;
  hmacKey: KeyMaterial;
}

export const walkinRoutes: FastifyPluginAsync<WalkinRoutesOptions> = async (fastify, options) => {
  fastify.post('/api/v1/walk-in', async (request, reply) => {
    const body = walkinIntakeSchema.parse(request.body);
    const ack = await fastify.withTenantTx({ tenantId: options.defaultTenantId }, (client) =>
      recordWalkinNonOracle(client, {
        tenantId: options.defaultTenantId,
        submission: body,
        keyring: options.keyring,
        hmacKey: options.hmacKey,
      }),
    );
    return reply.code(202).send(ack);
  });

  fastify.post('/api/v1/walk-in/batch', async (request, reply) => {
    const body = walkinBatchSchema.parse(request.body);
    const result = await fastify.withTenantTx({ tenantId: options.defaultTenantId }, (client) =>
      processWalkinBatch(client, {
        tenantId: options.defaultTenantId,
        clientBatchId: body.clientBatchId,
        items: body.items,
        keyring: options.keyring,
        hmacKey: options.hmacKey,
      }),
    );
    return reply.code(202).send(result);
  });
};
