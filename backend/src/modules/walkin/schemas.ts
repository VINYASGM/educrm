import { z } from 'zod';

export const walkinIntakeSchema = z.object({
  displayName: z.string().trim().min(1).max(120),
  programme: z.string().trim().min(1).max(160),
  campus: z.string().trim().min(1).max(120).default('Bengaluru Desk'),
  language: z.enum(['English', 'Hindi', 'Kannada', 'Tamil', 'Hinglish']).default('English'),
  phone: z.string().trim().min(10).max(20),
  email: z.string().trim().email().max(160),
  consentEnquiry: z.literal(true),
  noticeVersion: z.string().trim().min(1).max(64).default('DPDP-R3 v2.1 (EN)'),
});

export const walkinBatchSchema = z.object({
  clientBatchId: z.string().trim().min(1).max(128),
  items: z.array(walkinIntakeSchema).min(1).max(50),
});
