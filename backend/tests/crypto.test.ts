import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  CryptoError,
  computeBlindIndex,
  decryptPii,
  encryptPii,
  generateLeadToken,
  generateOpaqueToken,
  normalizeEmail,
  normalizeGovtId,
  normalizePhone,
  type EncryptionKeyring,
  type KeyMaterial,
} from '../src/lib/crypto.js';

const key = (): Buffer => randomBytes(32);

function ring(keyring: Record<string, KeyMaterial>, activeKeyVersion: string): EncryptionKeyring {
  return { activeKeyVersion, keys: keyring };
}

describe('AES-256-GCM envelope encryption', () => {
  it('round-trips plaintext including unicode and empty strings', () => {
    const keys = ring({ v1: key() }, 'v1');
    for (const plaintext of ['9876544821', 'aarav.canary@gmail.com', 'नमस्ते प्रिया 🎓', '']) {
      const field = encryptPii(plaintext, keys);
      expect(field.keyVersion).toBe('v1');
      expect(decryptPii(field, keys)).toBe(plaintext);
    }
  });

  it('emits iv.tag.ciphertext envelope with unique IVs per call', () => {
    const keys = ring({ v1: key() }, 'v1');
    const first = encryptPii('9876544821', keys);
    const second = encryptPii('9876544821', keys);
    expect(first.ciphertext.split('.')).toHaveLength(3);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });

  it('fails reliably when ciphertext, tag, or IV is tampered with', () => {
    const keys = ring({ v1: key() }, 'v1');
    const field = encryptPii('aarav@example.com', keys);
    const [iv, tag, ct] = field.ciphertext.split('.') as [string, string, string];

    const flipLastChar = (part: string): string => {
      const last = part.at(-1) ?? 'A';
      return part.slice(0, -1) + (last === 'A' ? 'B' : 'A');
    };

    for (const tampered of [
      [flipLastChar(iv), tag, ct],
      [iv, flipLastChar(tag), ct],
      [iv, tag, flipLastChar(ct)],
    ]) {
      expect(() => decryptPii({ keyVersion: 'v1', ciphertext: tampered.join('.') }, keys)).toThrow(
        CryptoError,
      );
    }
  });

  it('rejects malformed envelopes, missing keys, and wrong keys', () => {
    const keys = ring({ v1: key() }, 'v1');
    const field = encryptPii('9876544821', keys);

    expect(() => decryptPii({ keyVersion: 'v1', ciphertext: 'not-an-envelope' }, keys)).toThrow(
      CryptoError,
    );
    expect(() => decryptPii({ keyVersion: 'v1', ciphertext: `${field.ciphertext}.extra` }, keys)).toThrow(
      CryptoError,
    );
    expect(() => decryptPii({ ...field, keyVersion: 'v9' }, keys)).toThrow(CryptoError);
    expect(() => decryptPii(field, ring({ v1: key() }, 'v1'))).toThrow(CryptoError);
  });

  it('binds ciphertext to its key version via AAD', () => {
    const v1 = key();
    const v2 = key();
    const field = encryptPii('secret-value', ring({ v1 }, 'v1'));
    const rotated = ring({ v1, v2 }, 'v2');

    expect(decryptPii(field, rotated)).toBe('secret-value');
    expect(() => decryptPii({ ...field, keyVersion: 'v2' }, rotated)).toThrow(CryptoError);
  });

  it('supports key rotation by encrypting with the active version', () => {
    const v1 = key();
    const v2 = key();
    const initial = ring({ v1 }, 'v1');
    const rotated = ring({ v1, v2 }, 'v2');

    const oldField = encryptPii('old', initial);
    const newField = encryptPii('new', rotated);

    expect(oldField.keyVersion).toBe('v1');
    expect(newField.keyVersion).toBe('v2');
    expect(decryptPii(oldField, rotated)).toBe('old');
    expect(decryptPii(newField, rotated)).toBe('new');
  });

  it('accepts base64 key material and rejects wrong key lengths', () => {
    const raw = randomBytes(32).toString('base64');
    const keys = ring({ v1: raw }, 'v1');
    expect(decryptPii(encryptPii('hello', keys), keys)).toBe('hello');

    expect(() => encryptPii('hello', ring({ v1: randomBytes(16) }, 'v1'))).toThrow(CryptoError);
    expect(() => encryptPii('hello', ring({ v1: 'not base64!' }, 'v1'))).toThrow(CryptoError);
  });

  it('rejects invalid key version labels', () => {
    const keys = ring({ 'v.1': key() }, 'v.1');
    expect(() => encryptPii('hello', keys)).toThrow(CryptoError);
  });
});

describe('HMAC-SHA256 blind index', () => {
  const hmacKey = randomBytes(32);

  it('normalizes phone formats to one stable digest', () => {
    const variants = [
      '9876544821',
      '+91 98765 44821',
      '+919876544821',
      '098765 44821',
      '0091-98765-44821',
    ];
    const digests = new Set(variants.map((value) => computeBlindIndex('phone', value, hmacKey)));
    expect(digests.size).toBe(1);
    const [digest] = [...digests];
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).not.toContain('9876544821');
  });

  it('normalizes emails and government IDs', () => {
    expect(normalizePhone('+91 98765 44821')).toBe('+919876544821');
    expect(normalizeEmail('  Aarav.Kulkarni@Gmail.COM ')).toBe('aarav.kulkarni@gmail.com');
    expect(normalizeGovtId('abcde-1234-f')).toBe('ABCDE1234F');

    expect(computeBlindIndex('email', 'A@B.COM', hmacKey)).toBe(
      computeBlindIndex('email', 'a@b.com', hmacKey),
    );
    expect(computeBlindIndex('govt_id', 'abcde 1234 f', hmacKey)).toBe(
      computeBlindIndex('govt_id', 'ABCDE1234F', hmacKey),
    );
  });

  it('domain-separates by PII kind and key', () => {
    const sameValue = '9876544821';
    expect(computeBlindIndex('phone', sameValue, hmacKey)).not.toBe(
      computeBlindIndex('govt_id', sameValue, hmacKey),
    );
    expect(computeBlindIndex('phone', sameValue, hmacKey)).not.toBe(
      computeBlindIndex('phone', sameValue, randomBytes(32)),
    );
  });

  it('rejects short keys and malformed inputs', () => {
    expect(() => computeBlindIndex('phone', '9876544821', randomBytes(16))).toThrow(CryptoError);
    expect(() => computeBlindIndex('phone', '   ', hmacKey)).toThrow(CryptoError);
    expect(() => computeBlindIndex('email', 'not-an-email', hmacKey)).toThrow(CryptoError);
    expect(() => computeBlindIndex('govt_id', '--', hmacKey)).toThrow(CryptoError);
  });
});

describe('CSPRNG opaque tokens', () => {
  it('generates prefixed high-entropy lead tokens', () => {
    const tokens = new Set<string>();
    for (let i = 0; i < 500; i += 1) {
      const token = generateLeadToken();
      expect(token).toMatch(/^tok_[A-Za-z0-9_-]{22}$/);
      tokens.add(token);
    }
    expect(tokens.size).toBe(500);
  });

  it('supports custom prefixes and rejects unsafe inputs', () => {
    expect(generateOpaqueToken('ses')).toMatch(/^ses_[A-Za-z0-9_-]+$/);
    expect(() => generateOpaqueToken('BAD')).toThrow(CryptoError);
    expect(() => generateOpaqueToken('ok', 4)).toThrow(CryptoError);
    expect(() => generateOpaqueToken('ok', 128)).toThrow(CryptoError);
  });
});
