import { z } from 'zod';

export const demoRoleSchema = z.object({
  role: z.enum(['counsellor', 'team_lead', 'manager', 'dpo']),
});

export const passwordLoginSchema = z.object({
  email: z.string().trim().min(1).max(160),
  password: z.string().min(1).max(256),
});

export const failoverRequestSchema = z.object({
  reason: z.string().trim().min(5).max(300),
});

export const uuidIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const offboardBodySchema = z.object({
  reassignToUserId: z.string().uuid(),
});

export const webauthnLoginOptionsSchema = z.object({
  userCode: z.string().trim().min(1).max(64),
});

export const webauthnBootstrapOptionsSchema = z.object({
  userCode: z.string().trim().min(1).max(64),
  bootstrapToken: z.string().min(1).max(256),
});

export const webauthnBootstrapVerifySchema = z.object({
  challengeId: z.string().min(10).max(128),
  bootstrapToken: z.string().min(1).max(256),
  label: z.string().trim().min(2).max(80),
  response: z.object({
    id: z.string().min(1),
    rawId: z.string().min(1),
    type: z.literal('public-key'),
    response: z.object({
      clientDataJSON: z.string().min(1),
      attestationObject: z.string().min(1),
      transports: z.array(z.string()).optional(),
    }).passthrough(),
    clientExtensionResults: z.record(z.unknown()).default({}),
    authenticatorAttachment: z.enum(['platform', 'cross-platform']).optional(),
  }).passthrough(),
});

export const webauthnRegisterVerifySchema = z.object({
  challengeId: z.string().min(10).max(128),
  label: z.string().trim().min(2).max(80),
  response: z.object({
    id: z.string().min(1),
    rawId: z.string().min(1),
    type: z.literal('public-key'),
    response: z.object({
      clientDataJSON: z.string().min(1),
      attestationObject: z.string().min(1),
      transports: z.array(z.string()).optional(),
    }).passthrough(),
    clientExtensionResults: z.record(z.unknown()).default({}),
    authenticatorAttachment: z.enum(['platform', 'cross-platform']).optional(),
  }).passthrough(),
});

export const webauthnLoginVerifySchema = z.object({
  challengeId: z.string().min(10).max(128),
  response: z.object({
    id: z.string().min(1),
    rawId: z.string().min(1),
    type: z.literal('public-key'),
    response: z.object({
      clientDataJSON: z.string().min(1),
      authenticatorData: z.string().min(1),
      signature: z.string().min(1),
      userHandle: z.string().optional(),
    }).passthrough(),
    clientExtensionResults: z.record(z.unknown()).default({}),
    authenticatorAttachment: z.enum(['platform', 'cross-platform']).optional(),
  }).passthrough(),
});
