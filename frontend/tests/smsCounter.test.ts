import { describe, expect, it } from 'vitest';
import { countSmsSegments } from '../src/lib/smsCounter';

describe('countSmsSegments', () => {
  it('detects empty input as GSM-7 with 0 parts', () => {
    expect(countSmsSegments('')).toEqual({
      encoding: 'GSM-7',
      chars: 0,
      perPart: 160,
      parts: 0,
      remainingInPart: 160,
      hasLockedTokens: false,
    });
  });

  it('splits GSM-7 messages over 160 characters into 153-char segments', () => {
    const msg = 'A'.repeat(161);
    const res = countSmsSegments(msg);
    expect(res.encoding).toBe('GSM-7');
    expect(res.parts).toBe(2);
    expect(res.perPart).toBe(153);
  });

  it('switches to Unicode (70/67 limit) when Devanagari script is present', () => {
    const res = countSmsSegments('नमस्ते प्रिया जी, आपका आवेदन प्राप्त हुआ।');
    expect(res.encoding).toBe('Unicode');
    expect(res.perPart).toBe(70);
    expect(res.parts).toBe(1);
  });

  it('detects DLT locked placeholder tokens', () => {
    const res = countSmsSegments('Check slot at #url# or call #cbn#');
    expect(res.hasLockedTokens).toBe(true);
  });
});
