import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CALLING_WINDOW,
  countSmsSegments,
  getIstMinutes,
  getWhatsAppCswState,
  isWhatsAppCswOpen,
  isWithinCallingHours,
  validateDltContent,
} from '../src/lib/smsGuardrails.js';

describe('SMS segmentation (GSM-7 vs Unicode)', () => {
  it('handles empty input', () => {
    expect(countSmsSegments('')).toMatchObject({
      encoding: 'GSM-7',
      chars: 0,
      units: 0,
      perPart: 160,
      parts: 0,
      remainingInPart: 160,
      hasLockedTokens: false,
    });
  });

  it('treats plain ASCII as GSM-7 at 160/153 boundaries', () => {
    const single = countSmsSegments('a'.repeat(160));
    expect(single).toMatchObject({ encoding: 'GSM-7', parts: 1, perPart: 160, remainingInPart: 0 });

    const multi = countSmsSegments('a'.repeat(161));
    expect(multi).toMatchObject({
      encoding: 'GSM-7',
      parts: 2,
      perPart: 153,
      remainingInPart: 153 * 2 - 161,
    });

    const edge = countSmsSegments('a'.repeat(306));
    expect(edge).toMatchObject({ parts: 2, perPart: 153, remainingInPart: 0 });
    expect(countSmsSegments('a'.repeat(307)).parts).toBe(3);
  });

  it('counts GSM-7 extension characters as two septets', () => {
    expect(countSmsSegments('€'.repeat(80))).toMatchObject({
      encoding: 'GSM-7',
      chars: 80,
      units: 160,
      parts: 1,
    });
    expect(countSmsSegments('€'.repeat(81))).toMatchObject({ encoding: 'GSM-7', units: 162, parts: 2 });
    expect(countSmsSegments('a[]{}|^~\\')).toMatchObject({ encoding: 'GSM-7', units: 17 });
  });

  it('switches to Unicode for Devanagari and uses 70/67 limits', () => {
    const seventy = countSmsSegments('क'.repeat(70));
    expect(seventy).toMatchObject({ encoding: 'Unicode', parts: 1, perPart: 70, remainingInPart: 0 });

    const seventyOne = countSmsSegments('क'.repeat(71));
    expect(seventyOne).toMatchObject({ encoding: 'Unicode', parts: 2, perPart: 67, remainingInPart: 67 * 2 - 71 });

    expect(countSmsSegments('नमस्ते').encoding).toBe('Unicode');
  });

  it('counts emoji as two UTF-16 units', () => {
    expect(countSmsSegments('😀')).toMatchObject({ encoding: 'Unicode', chars: 2, units: 2 });
    expect(countSmsSegments('😀'.repeat(35))).toMatchObject({ parts: 1 });
    expect(countSmsSegments('😀'.repeat(36))).toMatchObject({ parts: 2, units: 72 });
  });

  it('flags DLT locked tokens', () => {
    expect(countSmsSegments('Pay at #url#').hasLockedTokens).toBe(true);
    expect(countSmsSegments('Call #cbn#').hasLockedTokens).toBe(true);
    expect(countSmsSegments('Hi #var#').hasLockedTokens).toBe(true);
    expect(countSmsSegments('Plain text').hasLockedTokens).toBe(false);
  });
});

describe('DLT content validation', () => {
  it('accepts approved templates using #url#, #cbn#, and #var#', () => {
    expect(
      validateDltContent(
        'EduCRM Admissions: We tried reaching you regarding your #var# enquiry. Request a slot at #url# or call #cbn#.',
      ),
    ).toEqual({ valid: true, errors: [] });
    expect(validateDltContent('Upload documents at #url#').valid).toBe(true);
    expect(validateDltContent('Helpdesk: #cbn#').valid).toBe(true);
  });

  it('rejects empty content, missing locked tokens, and unknown tokens', () => {
    expect(validateDltContent('   ').errors.map((issue) => issue.code)).toEqual(['EMPTY_MESSAGE']);
    expect(validateDltContent('Reminder for your #var# application').errors.map((issue) => issue.code)).toEqual([
      'MISSING_LOCKED_TOKEN',
    ]);
    expect(validateDltContent('Apply at #promo# or #url#').errors.map((issue) => issue.code)).toContain(
      'UNKNOWN_TOKEN',
    );
  });

  it('rejects raw URLs and raw phone numbers', () => {
    expect(validateDltContent('Apply at https://educrm.example #url#').errors.map((issue) => issue.code)).toContain(
      'RAW_URL_NOT_ALLOWED',
    );
    expect(validateDltContent('Visit educrm.in today #url#').errors.map((issue) => issue.code)).toContain(
      'RAW_URL_NOT_ALLOWED',
    );
    expect(validateDltContent('Call 9876543210 now #cbn#').errors.map((issue) => issue.code)).toContain(
      'RAW_PHONE_NOT_ALLOWED',
    );
    expect(validateDltContent('Call 1800 123 4567 now #cbn#').errors.map((issue) => issue.code)).toContain(
      'RAW_PHONE_NOT_ALLOWED',
    );
  });

  it('requires exact lowercase, properly delimited placeholders', () => {
    expect(validateDltContent('Apply at #URL#').errors.map((issue) => issue.code)).toContain('MALFORMED_TOKEN');
    expect(validateDltContent('Apply at #url or call #cbn#').errors.map((issue) => issue.code)).toContain(
      'MALFORMED_TOKEN',
    );
  });
});

describe('IST calling-hour window', () => {
  const ist = (isoLocal: string): Date => new Date(isoLocal);

  it('resolves IST clock minutes from UTC instants', () => {
    expect(getIstMinutes(new Date('2026-12-26T03:30:00.000Z'))).toBe(9 * 60);
    expect(getIstMinutes(new Date('2026-12-26T15:29:00.000Z'))).toBe(20 * 60 + 59);
    expect(getIstMinutes(new Date('2026-12-25T18:30:00.000Z'))).toBe(0);
  });

  it('enforces 09:00 inclusive to 21:00 exclusive by default', () => {
    expect(DEFAULT_CALLING_WINDOW).toEqual({ start: '09:00', end: '21:00' });
    expect(isWithinCallingHours(ist('2026-12-26T03:29:00.000Z'))).toBe(false);
    expect(isWithinCallingHours(ist('2026-12-26T03:30:00.000Z'))).toBe(true);
    expect(isWithinCallingHours(ist('2026-12-26T15:29:00.000Z'))).toBe(true);
    expect(isWithinCallingHours(ist('2026-12-26T15:30:00.000Z'))).toBe(false);
    expect(isWithinCallingHours(ist('2026-12-25T18:30:00.000Z'))).toBe(false);
  });

  it('supports custom and overnight windows', () => {
    const custom = { start: '10:00', end: '12:00' };
    expect(isWithinCallingHours(ist('2026-12-26T04:29:00.000Z'), custom)).toBe(false);
    expect(isWithinCallingHours(ist('2026-12-26T04:30:00.000Z'), custom)).toBe(true);
    expect(isWithinCallingHours(ist('2026-12-26T06:29:00.000Z'), custom)).toBe(true);
    expect(isWithinCallingHours(ist('2026-12-26T06:30:00.000Z'), custom)).toBe(false);

    const overnight = { start: '22:00', end: '06:00' };
    expect(isWithinCallingHours(ist('2026-12-26T16:29:00.000Z'), overnight)).toBe(false);
    expect(isWithinCallingHours(ist('2026-12-26T16:30:00.000Z'), overnight)).toBe(true);
    expect(isWithinCallingHours(ist('2026-12-26T00:00:00.000Z'), overnight)).toBe(true);
    expect(isWithinCallingHours(ist('2026-12-26T00:30:00.000Z'), overnight)).toBe(false);
  });

  it('rejects malformed window configs and invalid dates', () => {
    expect(() => isWithinCallingHours(new Date(), { start: '9am' })).toThrow(RangeError);
    expect(() => isWithinCallingHours(new Date('invalid'))).toThrow(RangeError);
  });
});

describe('WhatsApp 24h customer service window', () => {
  const now = new Date('2026-12-26T12:00:00.000Z');

  it('stays open within 24 hours of the last inbound message', () => {
    const state = getWhatsAppCswState('2026-12-25T13:00:00.000Z', now);
    expect(state).toEqual({
      open: true,
      requiresTemplate: false,
      expiresAt: '2026-12-26T13:00:00.000Z',
      remainingMs: 60 * 60 * 1000,
    });
    expect(isWhatsAppCswOpen('2026-12-25T13:00:00.000Z', now)).toBe(true);
  });

  it('closes exactly at the 24h boundary and afterwards', () => {
    expect(getWhatsAppCswState('2026-12-25T12:00:00.000Z', now)).toEqual({
      open: false,
      requiresTemplate: true,
      expiresAt: '2026-12-26T12:00:00.000Z',
      remainingMs: 0,
    });
    expect(getWhatsAppCswState('2026-12-24T12:00:00.000Z', now).requiresTemplate).toBe(true);
  });

  it('treats missing or invalid inbound timestamps as closed', () => {
    for (const value of [null, undefined, '', 'not-a-date']) {
      const state = getWhatsAppCswState(value, now);
      expect(state.open).toBe(false);
      expect(state.requiresTemplate).toBe(true);
      expect(state.expiresAt).toBeNull();
    }
    expect(getWhatsAppCswState(new Date('2026-12-25T18:00:00.000Z'), now).open).toBe(true);
  });
});
