import type { LeadRecord } from '@/types/domain';
import { hasContactConsent } from '@/lib/dpdp';

export type QueueFilter = 'all' | 'wa_expiring' | 'sla_overdue' | 'missed_call';

export function rankFocusQueue(leads: LeadRecord[], nowMs = Date.now()): LeadRecord[] {
  const score = (lead: LeadRecord): number => {
    if (!hasContactConsent(lead.consent)) return -1000;
    let pts = 0;
    if (lead.missedCall) pts += 500;
    if (lead.waWindowExpiresAt) {
      const msLeft = new Date(lead.waWindowExpiresAt).getTime() - nowMs;
      if (msLeft > 0 && msLeft <= 2 * 3600 * 1000) pts += 400;
      else if (msLeft > 0) pts += 120;
    }
    if (lead.slaBreached) pts += 350;
    if (lead.stage === 'new') pts += 200;
    if (lead.stage === 'shortlisted' || lead.stage === 'application_started') pts += 150;
    return pts - lead.lastTouchHoursAgo;
  };

  return [...leads].sort((a, b) => score(b) - score(a));
}

export function filterQueueLeads(leads: LeadRecord[], filter: QueueFilter, nowMs = Date.now()): LeadRecord[] {
  if (filter === 'all') return leads;
  return leads.filter((lead) => {
    if (filter === 'missed_call') return lead.missedCall;
    if (filter === 'sla_overdue') return lead.slaBreached;
    if (filter === 'wa_expiring') {
      if (!lead.waWindowExpiresAt) return false;
      const msLeft = new Date(lead.waWindowExpiresAt).getTime() - nowMs;
      return msLeft > 0 && msLeft <= 2 * 3600 * 1000;
    }
    return true;
  });
}
