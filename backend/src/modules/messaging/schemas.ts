import { z } from 'zod';

export const leadTokenParamsSchema = z.object({
  token: z.string().regex(/^tok_[A-Za-z0-9_-]{4,64}$/),
});

export const docPreviewParamsSchema = z.object({
  token: z.string().regex(/^tok_[A-Za-z0-9_-]{4,64}$/),
  docId: z.string().uuid(),
});

export const audioPreviewParamsSchema = z.object({
  token: z.string().regex(/^tok_[A-Za-z0-9_-]{4,64}$/),
  eventId: z.string().uuid(),
});

export const sendMessageBodySchema = z.object({
  channel: z.enum(['voice', 'whatsapp', 'sms', 'email', 'web_chat', 'video', 'walk_in', 'internal_note']),
  body: z.string().trim().min(1).max(4000),
  templateName: z.string().trim().min(1).max(128).optional(),
});

export const callEndBodySchema = z.object({
  durationSec: z.number().int().min(0).max(14_400),
  summary: z.string().trim().min(1).max(1000).default('Masked WebRTC call ended.'),
});

export const saveDispositionBodySchema = z.object({
  outcome: z.string().trim().min(1).max(120),
  note: z.string().trim().max(1000).default(''),
});

export const undoDispositionBodySchema = z.object({
  eventId: z.string().uuid(),
  savedAt: z.string().datetime(),
});
