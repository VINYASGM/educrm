import { describe, expect, it } from 'vitest';
import { INITIAL_EVENTS, INITIAL_LEADS } from '@/services/mock/fixtures';
import {
  buildInboxThreads,
  filterFocusQueueActive,
} from '@/lib/inboxThreads';

describe('Focus Queue vs Unified Inbox separation', () => {
  it('excludes enrolled, lost, and opted-out leads from active Focus Queue', () => {
    const active = filterFocusQueueActive(INITIAL_LEADS);
    expect(active.some((l) => l.stage === 'enrolled')).toBe(false);
    expect(active.some((l) => l.stage === 'lost')).toBe(false);
    expect(active.some((l) => l.consent.optedOut)).toBe(false);
    expect(active.length).toBeLessThan(INITIAL_LEADS.length);
  });

  it('includes all leads in Unified Inbox sorted newest-first with latest message preview', () => {
    const threads = buildInboxThreads(INITIAL_LEADS, INITIAL_EVENTS);
    expect(threads).toHaveLength(INITIAL_LEADS.length);
    for (let i = 1; i < threads.length; i += 1) {
      expect(new Date(threads[i - 1].lastTimestamp).getTime()).toBeGreaterThanOrEqual(
        new Date(threads[i].lastTimestamp).getTime(),
      );
    }
    const aarav = threads.find((t) => t.lead.token === 'tok_8f2a9c');
    expect(aarav?.preview.length).toBeGreaterThan(0);
    expect(aarav?.latestChannel).toBe('whatsapp');
    expect(aarav?.latestDirection).toBe('inbound');
  });

  it('filters Unified Inbox by channel and masked search query (name/programme/last4)', () => {
    const threads = buildInboxThreads(INITIAL_LEADS, INITIAL_EVENTS);
    const waOnly = buildInboxThreads(INITIAL_LEADS, INITIAL_EVENTS, { channel: 'whatsapp' });
    expect(waOnly.length).toBeGreaterThan(0);
    expect(waOnly.every((t) => t.latestChannel === 'whatsapp')).toBe(true);

    const byLast4 = buildInboxThreads(INITIAL_LEADS, INITIAL_EVENTS, { query: '4821' });
    expect(byLast4.map((t) => t.lead.token)).toEqual(['tok_8f2a9c']);

    expect(threads.length).toBeGreaterThan(waOnly.length);
  });
});
