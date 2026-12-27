import { z } from 'zod';

export const admissionStageSchema = z.enum([
  'new',
  'contacted',
  'counselling_done',
  'shortlisted',
  'application_started',
  'docs_verified',
  'fee_applied',
  'enrolled',
  'lost',
]);

export const leadTokenParamsSchema = z.object({
  token: z.string().regex(/^tok_[A-Za-z0-9_-]{4,64}$/),
});

export const leadListQuerySchema = z.object({
  limit: z.union([z.string(), z.number()]).optional(),
  cursor: z.string().optional(),
  stage: admissionStageSchema.optional(),
  source: z
    .enum([
      'Meta Ads',
      'Google Ads',
      'Shiksha',
      'Collegedunia',
      'Walk-In QR',
      'Missed Call',
      'Website Chat',
    ])
    .optional(),
});

export const updateLeadStageSchema = z.object({
  stage: admissionStageSchema,
  version: z.number().int().min(1),
});

export const addAlternateContactSchema = z.object({
  phone: z.string().trim().min(10).max(20),
});

export const reassignLeadSchema = z.object({
  newOwnerId: z.string().uuid(),
});

export const webhookLeadSchema = z.object({
  displayName: z.string().trim().min(1).max(120),
  programme: z.string().trim().min(1).max(160),
  campus: z.string().trim().min(1).max(120).default('Bengaluru (Online)'),
  language: z.enum(['English', 'Hindi', 'Kannada', 'Tamil', 'Hinglish']).default('English'),
  phone: z.string().trim().min(10).max(20),
  email: z.string().trim().email().max(160),
  campaign: z.string().trim().max(120).optional(),
  noticeVersion: z.string().trim().min(1).max(64).default('DPDP-R3 v2.1 (EN)'),
});
