import { z } from 'zod';

export const dpdpTokenParamsSchema = z.object({
  token: z.string().regex(/^tok_[A-Za-z0-9_-]{4,64}$/),
});
