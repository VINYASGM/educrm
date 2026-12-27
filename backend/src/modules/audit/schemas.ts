import { z } from 'zod';

export const auditListQuerySchema = z.object({
  limit: z.union([z.string(), z.number()]).optional(),
  cursor: z.string().optional(),
  action: z.string().max(64).optional(),
  leadToken: z.string().max(128).optional(),
});

export const uebaFreezeParamsSchema = z.object({
  id: z.string().uuid(),
});
