import type { ConsentState } from '@/types/domain';

/**
 * Returns true only when required DPDP enquiry consent is present and the
 * student has not opted out across channels.
 */
export function hasContactConsent(consent: ConsentState): boolean {
  return Boolean(consent.enquiry) && !consent.optedOut;
}

/**
 * Returns a concise DPDP compliance block reason when outbound contact must be
 * prevented, or null when contact is permitted.
 */
export function getDpdpBlockReason(consent: ConsentState): string | null {
  if (consent.optedOut) {
    return 'DPDP consent has been withdrawn. Contact is blocked until consent is restored.';
  }
  if (!consent.enquiry) {
    return 'DPDP consent is missing. Contact is blocked until consent is recorded.';
  }
  return null;
}
