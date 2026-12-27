import type { MaskedEmail, MaskedGovtId, MaskedPhone, OpaqueLeadToken, UserRole } from './identity';

export type ChannelType =
  | 'voice'
  | 'whatsapp'
  | 'sms'
  | 'email'
  | 'web_chat'
  | 'video'
  | 'walk_in'
  | 'internal_note'
  | 'system';

export type AdmissionStage =
  | 'new'
  | 'contacted'
  | 'counselling_done'
  | 'shortlisted'
  | 'application_started'
  | 'docs_verified'
  | 'fee_applied'
  | 'enrolled'
  | 'lost';

export const STAGE_LABELS: Record<AdmissionStage, string> = {
  new: 'New',
  contacted: 'Contacted',
  counselling_done: 'Counselling Done',
  shortlisted: 'Shortlisted',
  application_started: 'Application Started',
  docs_verified: 'Docs Verified',
  fee_applied: 'Fee / Portal Applied',
  enrolled: 'Enrolled',
  lost: 'Lost',
};

export const STAGE_ORDER: AdmissionStage[] = [
  'new',
  'contacted',
  'counselling_done',
  'shortlisted',
  'application_started',
  'docs_verified',
  'fee_applied',
  'enrolled',
  'lost',
];

export type LeadSource =
  | 'Meta Ads'
  | 'Google Ads'
  | 'Shiksha'
  | 'Collegedunia'
  | 'Walk-In QR'
  | 'Missed Call'
  | 'Website Chat';

export interface ConsentState {
  enquiry: boolean;
  promo: boolean;
  recording: boolean;
  isMinor: boolean;
  optedOut: boolean;
  noticeVersion: string;
  updatedAt: string;
}

export interface HouseholdMember {
  token: OpaqueLeadToken;
  name: string;
  relation: 'Student' | 'Parent / Guardian' | 'Sibling';
  maskedPhone: MaskedPhone;
  programme: string;
  stage: AdmissionStage;
}

export interface DocChecklistItem {
  id: string;
  label: string;
  status: 'verified' | 'pending' | 'missing';
  uploadedAt?: string;
  previewNote: string;
}

export interface KnowledgeSnippet {
  id: string;
  title: string;
  programme: string;
  body: string;
  sourceLabel: string;
  lastVerified: string;
  verifiedByHuman: boolean;
}

export interface LeadRecord {
  token: OpaqueLeadToken;
  displayName: string;
  programme: string;
  campus: string;
  language: 'English' | 'Hindi' | 'Kannada' | 'Tamil' | 'Hinglish';
  source: LeadSource;
  stage: AdmissionStage;
  ownerId: string;
  ownerName: string;
  maskedPhone: MaskedPhone;
  maskedEmail: MaskedEmail;
  maskedGovtId?: MaskedGovtId;
  phoneLast4Hint: string;
  hasAlternateContact: boolean;
  alternateCount: number;
  lastChannel: Exclude<ChannelType, 'internal_note' | 'system'>;
  lastActivityAt: string;
  lastTouchHoursAgo: number;
  slaDueAt?: string;
  slaBreached: boolean;
  missedCall: boolean;
  waWindowExpiresAt?: string; // ISO timestamp for 24h CSW
  nextFollowUpAt?: string;
  consent: ConsentState;
  household: HouseholdMember[];
  docs: DocChecklistItem[];
  snippets: KnowledgeSnippet[];
  version?: number;
  isDemoData: boolean;
}

export interface ChannelEvent {
  id: string;
  leadToken: OpaqueLeadToken;
  channel: ChannelType;
  direction: 'inbound' | 'outbound' | 'internal' | 'system';
  author: string;
  timestamp: string;
  body: string;
  durationSec?: number;
  waStatus?: 'sent' | 'delivered' | 'read';
  templateName?: string;
  meta?: string;
}

export interface WaTemplate {
  id: string;
  name: string;
  category: 'Utility' | 'Marketing' | 'Authentication';
  body: string;
  lastUsedDaysAgo: number;
  decayWarning?: boolean;
}

export interface DltTemplate {
  id: string;
  header: string;
  label: string;
  body: string;
}

export type AuditAction =
  | 'LEAD_OPENED'
  | 'SEARCH_EXECUTED'
  | 'CALL_STARTED'
  | 'CALL_ENDED'
  | 'DISPOSITION_SAVED'
  | 'AUDIO_PLAYED'
  | 'DOC_PREVIEWED'
  | 'MESSAGE_SENT'
  | 'INTERNAL_NOTE_ADDED'
  | 'ALT_CONTACT_ADDED'
  | 'STAGE_UPDATED'
  | 'CONSENT_OPTOUT_SYNCED'
  | 'CONTACT_BLOCKED_DPDP'
  | 'EXPORT_DENIED'
  | 'FAILOVER_REQUESTED'
  | 'FAILOVER_APPROVED'
  | 'FAILOVER_ENDED'
  | 'SESSION_FROZEN'
  | 'WALKIN_CAPTURED'
  | 'ROLE_SWITCHED'
  | 'DEVICE_ENROLLED'
  | 'SESSION_SIGNED_IN'
  | 'SESSION_SIGNED_OUT';

export interface AuditEntry {
  id: string;
  timestamp: string;
  actorName: string;
  actorRole: UserRole;
  workstationId: string;
  action: AuditAction;
  leadToken?: OpaqueLeadToken;
  summary: string;
  severity: 'info' | 'warn' | 'critical';
}

export interface DeviceRecord {
  id: string;
  label: string;
  ownerName: string;
  passkeyType: 'Hardware WebAuthn' | 'Platform TPM';
  ipMasked: string;
  lastSeen: string;
  status: 'active' | 'revoked';
}

export interface DpdpLedgerRow {
  id: string;
  leadToken: OpaqueLeadToken;
  subjectLabel: string;
  state: 'Active' | 'Quarantined' | 'Purged';
  requestType: 'Notice Issued' | 'Erasure (Sec 12)' | 'Opt-Out Sync' | 'DSR Access';
  purgeDueDate: string;
  slaDaysLeft?: number;
  suppressedHashCount: number;
}

export interface UebaAlert {
  id: string;
  actorName: string;
  workstationId: string;
  reason: string;
  viewRate: string;
  detectedAt: string;
  status: 'open' | 'frozen' | 'dismissed';
}

export interface CalendarSlot {
  id: string;
  leadToken: OpaqueLeadToken;
  leadName: string;
  programme: string;
  type: 'callback' | 'video_demo' | 'walk_in';
  scheduledFor: string;
  ownerName: string;
  status: 'upcoming' | 'completed' | 'missed';
}

export interface PodMemberPulse {
  id: string;
  name: string;
  state: 'on_call' | 'available' | 'wrap_up' | 'on_leave';
  callsToday: number;
  slaBreaches: number;
  avgFirstResponseMin: number;
  buddyName?: string;
}

export interface CpaChannelRow {
  source: LeadSource;
  leads: number;
  contacted: number;
  enrolled: number;
  spendInr: number;
}

export interface CallState {
  active: boolean;
  status: 'idle' | 'ringing' | 'connected' | 'hold';
  leadToken?: OpaqueLeadToken;
  leadName?: string;
  maskedPhone?: string;
  startedAt?: number;
  muted: boolean;
  audioOnlyFallback: boolean;
  supervisorMode?: 'none' | 'listening' | 'whispering';
}
