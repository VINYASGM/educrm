import { describe, expect, it } from 'vitest';
import { getCountdown } from '../src/lib/timers';

describe('getCountdown', () => {
  const now = new Date('2026-12-26T12:00:00Z').getTime();

  it('flags expired timestamps', () => {
    const past = new Date(now - 5000).toISOString();
    expect(getCountdown(past, now).expired).toBe(true);
    expect(getCountdown(past, now).label).toBe('Expired');
  });

  it('flags urgent timestamps within 2 hours', () => {
    const soon = new Date(now + 45 * 60 * 1000).toISOString();
    const res = getCountdown(soon, now);
    expect(res.expired).toBe(false);
    expect(res.urgent).toBe(true);
    expect(res.label).toBe('45:00');
  });

  it('does not flag timestamps past the 2 hour window as urgent', () => {
    const later = new Date(now + 5 * 3600 * 1000).toISOString();
    const res = getCountdown(later, now);
    expect(res.urgent).toBe(false);
    expect(res.label).toBe('05:00:00');
  });
});
