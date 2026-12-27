import type { ChannelEvent, ChannelType, LeadRecord } from '@/types/domain';
import { hasContactConsent } from '@/lib/dpdp';

export type InboxChannelFilter =
  | 'all'
  | 'whatsapp'
  | 'voice'
  | 'sms'
  | 'email'
  | 'video'
  | 'walk_in';

export const INBOX_CHANNEL_FILTERS: { id: InboxChannelFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'whatsapp', label: 'WA' },
  { id: 'voice', label: 'Voice' },
  { id: 'sms', label: 'SMS' },
  { id: 'email', label: 'Email' },
  { id: 'video', label: 'Video' },
  { id: 'walk_in', label: 'Walk-In' },
];

export interface InboxThread {
  lead: LeadRecord;
  latestChannel: ChannelType;
  latestDirection: ChannelEvent['direction'];
  lastTimestamp: string;
  preview: string;
  eventCount: number;
}

export function filterFocusQueueActive(leads: LeadRecord[]): LeadRecord[] {
  return leads.filter(
    (lead) =>
      lead.stage !== 'enrolled' &&
      lead.stage !== 'lost' &&
      hasContactConsent(lead.consent),
  );
}

export function buildInboxThreads(
  leads: LeadRecord[],
  events: ChannelEvent[],
  options: { channel?: InboxChannelFilter; query?: string } = {},
): InboxThread[] {
  const channelFilter = options.channel ?? 'all';
  const q = (options.query ?? '').trim().toLowerCase();

  const eventsByLead = new Map<string, ChannelEvent[]>();
  for (const ev of events) {
    const list = eventsByLead.get(ev.leadToken);
    if (list) list.push(ev);
    else eventsByLead.set(ev.leadToken, [ev]);
  }

  const threads: InboxThread[] = leads.map((lead) => {
    const leadEvents = (eventsByLead.get(lead.token) ?? []).sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
    );
    const latest = leadEvents[0];
    return {
      lead,
      latestChannel: latest ? latest.channel : lead.lastChannel,
      latestDirection: latest ? latest.direction : 'system',
      lastTimestamp: latest ? latest.timestamp : lead.lastActivityAt,
      preview: latest
        ? latest.body.replace(/\s+/g, ' ').trim()
        : `${lead.source} · ${lead.programme}`,
      eventCount: leadEvents.length,
    };
  });

  threads.sort(
    (a, b) => new Date(b.lastTimestamp).getTime() - new Date(a.lastTimestamp).getTime(),
  );

  return threads.filter((thread) => {
    if (channelFilter !== 'all' && thread.latestChannel !== channelFilter) {
      return false;
    }
    if (q.length > 0) {
      const hay = `${thread.lead.displayName} ${thread.lead.programme} ${thread.lead.phoneLast4Hint} ${thread.preview}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
