import { describe, expect, it } from 'vitest';
import { getDpdpBlockReason, hasContactConsent } from '@/lib/dpdp';
import type { ConsentState } from '@/types/domain';

const baseConsent: ConsentState = {
  enquiry: true,
  promo: false,
  recording: false,
  isMinor: false,
  optedOut: false,
  noticeVersion: 'DPDP-R3 v2.1 (EN)',
  updatedAt: '2026-12-27T00:00:00.000Z',
};

describe('DPDP contact consent guard', () => {
  it('allows contact when enquiry consent is present and not opted out', () => {
    expect(hasContactConsent(baseConsent)).toBe(true);
    expect(getDpdpBlockReason(baseConsent)).toBeNull();
  });

  it('blocks contact when opted out even if enquiry consent was previously true', () => {
    const consent = { ...baseConsent, optedOut: true };
    expect(hasContactConsent(consent)).toBe(false);
    expect(getDpdpBlockReason(consent)).toContain('DPDP consent has been withdrawn');
  });

  it('blocks contact when enquiry consent is missing', () => {
    const consent = { ...baseConsent, enquiry: false };
    expect(hasContactConsent(consent)).toBe(false);
    expect(getDpdpBlockReason(consent)).toContain('DPDP consent is missing');
  });

  it('blocks contact when opted out and enquiry consent is missing', () => {
    const consent = { ...baseConsent, enquiry: false, optedOut: true };
    expect(hasContactConsent(consent)).toBe(false);
    expect(getDpdpBlockReason(consent)).toBeTruthy();
  });
});
