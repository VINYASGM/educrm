import { describe, expect, it } from 'vitest';
import {
  assertNoRawPii,
  findRawPiiLeaks,
  maskEmail,
  maskGovtId,
  maskIp,
  maskPhone,
} from '../src/lib/masking.js';

const BULLET = '•';

describe('maskPhone', () => {
  it('produces the canonical +91 masked format for every input shape', () => {
    for (const raw of ['9876544821', '+91 98765 44821', '+919876544821', '09876544821', '0091-98765-44821']) {
      expect(maskPhone(raw)).toBe(`+91 ${BULLET.repeat(6)}4821`);
    }
  });

  it('never returns raw digits or the raw national number', () => {
    const raw = '+91 98765 44821';
    const masked = maskPhone(raw);
    expect(masked).not.toContain('9876544821');
    expect(masked).not.toContain('98765');
    expect(masked).not.toContain('+9198765');
  });

  it('fully masks empty, short, or non-numeric input', () => {
    for (const raw of ['', '   ', 'abc', '12']) {
      expect(maskPhone(raw)).toBe(`+91 ${BULLET.repeat(10)}`);
    }
  });
});

describe('maskEmail', () => {
  it('keeps only the first local character and lowercased domain', () => {
    expect(maskEmail('Aarav.Kulkarni@Gmail.com')).toBe(`a${BULLET.repeat(3)}@gmail.com`);
    expect(maskEmail('  Priya@yahoo.in ')).toBe(`p${BULLET.repeat(3)}@yahoo.in`);
    expect(maskEmail('k@example.org')).toBe(`k${BULLET.repeat(3)}@example.org`);
  });

  it('never returns the raw local part or full email', () => {
    const raw = 'aarav.canary@gmail.com';
    const masked = maskEmail(raw);
    expect(masked).not.toContain('aarav');
    expect(masked).not.toContain(raw);
  });

  it('falls back to a fully masked placeholder for malformed input', () => {
    const fallback = `${BULLET.repeat(3)}@${BULLET.repeat(3)}`;
    for (const raw of ['', 'not-an-email', 'a@b', 'a b@c.com', '@example.com', 'a@', 'a@b@c.com']) {
      expect(maskEmail(raw)).toBe(fallback);
    }
  });
});

describe('maskGovtId', () => {
  it('masks APAAR IDs to label plus last two digits', () => {
    expect(maskGovtId('123456789092', 'apaar')).toBe(`APAAR ${BULLET.repeat(4)}-${BULLET.repeat(2)}92`);
    expect(maskGovtId('1234 5678 9092', 'apaar')).not.toContain('1234567890');
  });

  it('masks Aadhaar IDs in grouped form', () => {
    const masked = maskGovtId('1234 5678 9092', 'aadhaar');
    expect(masked).toBe(
      `Aadhaar ${BULLET.repeat(4)}-${BULLET.repeat(4)}-${BULLET.repeat(2)}92`,
    );
    expect(masked).not.toContain('12345678');
  });

  it('masks PAN identifiers', () => {
    expect(maskGovtId('abcde1234f', 'pan')).toBe(`PAN ${BULLET.repeat(8)}4F`);
    expect(maskGovtId('ABCDE1234F', 'pan')).not.toContain('ABCDE');
  });

  it('fully masks malformed IDs instead of echoing raw characters', () => {
    expect(maskGovtId('', 'aadhaar')).toBe(`Aadhaar ${BULLET.repeat(4)}`);
    expect(maskGovtId('12345', 'aadhaar')).not.toContain('12345');
    expect(maskGovtId('ABC-XYZ', 'pan')).not.toContain('XYZ');
    expect(maskGovtId('98765-4321', 'apaar')).not.toContain('4321');
  });
});

describe('maskIp', () => {
  it('masks IPv4 and IPv6 addresses', () => {
    expect(maskIp('103.21.44.42')).toBe(`103.21.${BULLET.repeat(3)}.42`);
    expect(maskIp('2401:4900:1c2a:1234::1')).toBe(`2401:4900:${BULLET.repeat(4)}`);
  });

  it('falls back to a placeholder for invalid values', () => {
    expect(maskIp('unknown')).toBe(
      `${BULLET.repeat(3)}.${BULLET.repeat(3)}.${BULLET.repeat(3)}.${BULLET.repeat(3)}`,
    );
  });
});

describe('canary leak detection', () => {
  const canaries = ['9876544821', 'aarav.canary@gmail.com'];

  it('detects raw PII anywhere in nested payloads', () => {
    const payload = {
      leads: [{ token: 'tok_x', note: 'call 9876544821' }],
      nested: { contact: { email: 'Aarav.Canary@Gmail.com' } },
    };
    const leaks = findRawPiiLeaks(payload, canaries);
    expect(leaks).toEqual(['9876544821', 'aarav.canary@gmail.com']);
    expect(() => assertNoRawPii(payload, canaries)).toThrow(/Raw PII leak/);
  });

  it('passes when payloads only carry masked forms', () => {
    const payload = {
      maskedPhone: maskPhone('9876544821'),
      maskedEmail: maskEmail('aarav.canary@gmail.com'),
      maskedGovtId: maskGovtId('123456789092', 'apaar'),
    };
    expect(findRawPiiLeaks(payload, canaries)).toEqual([]);
    expect(() => assertNoRawPii(payload, canaries)).not.toThrow();
  });

  it('handles circular structures and ignores tiny canaries', () => {
    const node: Record<string, unknown> = { note: 'safe' };
    node.self = node;
    expect(findRawPiiLeaks(node, ['', '99'])).toEqual([]);
  });
});
