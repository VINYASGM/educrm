import { z } from 'zod';

export const stuckRadarQuerySchema = z.object({
  minHours: z.coerce.number().int().min(1).max(720).default(24),
});
