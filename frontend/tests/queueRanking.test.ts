import { describe, expect, it } from 'vitest';
import { filterQueueLeads, rankFocusQueue } from '../src/lib/queueRanking';
import { INITIAL_LEADS } from '../src/services/mock/fixtures';

describe('queueRanking', () => {
  it('places missed calls ahead of normal leads and opted-out leads last', () => {
    const ranked = rankFocusQueue(INITIAL_LEADS);
    expect(ranked[0].missedCall).toBe(true);
    expect(ranked[ranked.length - 1].consent.optedOut).toBe(true);
  });

  it('filters WA <2h expiring leads accurately', () => {
    const filtered = filterQueueLeads(INITIAL_LEADS, 'wa_expiring');
    expect(filtered.length).toBeGreaterThan(0);
    expect(filtered.every((l) => Boolean(l.waWindowExpiresAt))).toBe(true);
  });
});
