// Branded zero-exfiltration types.
// Raw student phone numbers, emails, and government IDs are structurally
// barred from Counsellor/Team-Lead API payloads.

declare const __brand: unique symbol;
type Brand<T, Name extends string> = T & { readonly [__brand]: Name };

export type OpaqueLeadToken = Brand<string, 'OpaqueLeadToken'>;
export type MaskedPhone = Brand<string, 'MaskedPhone'>;
export type MaskedEmail = Brand<string, 'MaskedEmail'>;
export type MaskedGovtId = Brand<string, 'MaskedGovtId'>;

export const asLeadToken = (value: string): OpaqueLeadToken => value as OpaqueLeadToken;
export const asMaskedPhone = (value: string): MaskedPhone => value as MaskedPhone;
export const asMaskedEmail = (value: string): MaskedEmail => value as MaskedEmail;
export const asMaskedGovtId = (value: string): MaskedGovtId => value as MaskedGovtId;

export type UserRole = 'counsellor' | 'team_lead' | 'manager' | 'dpo';

export type SecurityPostureState = 'verified' | 'failover' | 'blocked';

export interface SessionPosture {
  state: SecurityPostureState;
  actorId: string;
  actorName: string;
  role: UserRole;
  workstationId: string;
  egressIpMasked: string;
  passkeyVerified: boolean;
  failoverExpiresAt?: string;
  failoverReason?: string;
  auditActive: boolean;
}
