import type { AuditAction, AuditEntry, ChannelEvent, LeadRecord } from '@/types/domain';
import type { OpaqueLeadToken, SessionPosture } from '@/types/identity';

export interface ChannelSendPayload {
  leadToken: OpaqueLeadToken;
  channel: ChannelEvent['channel'];
  body: string;
  templateName?: string;
}

export interface EduCrmAdapters {
  listLeads: () => Promise<LeadRecord[]>;
  listEvents: (leadToken: OpaqueLeadToken) => Promise<ChannelEvent[]>;
  sendMessage: (payload: ChannelSendPayload) => Promise<ChannelEvent>;
  emitAudit: (action: AuditAction, summary: string, opts?: { leadToken?: OpaqueLeadToken; severity?: AuditEntry['severity'] }) => void;
  getPosture: () => SessionPosture;
}
