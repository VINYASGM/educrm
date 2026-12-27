import { z } from 'zod';

export const createCalendarSlotSchema = z.object({
  leadToken: z.string().regex(/^tok_[A-Za-z0-9_-]{4,64}$/),
  type: z.enum(['callback', 'video_demo', 'walk_in']),
  scheduledFor: z.string().datetime(),
});
