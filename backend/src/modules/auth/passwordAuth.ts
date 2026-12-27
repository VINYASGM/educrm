import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

export const SCRYPT_KEYLEN = 64;
const SCRYPT_PARAMS = { N: 16_384, r: 8, p: 1 } as const;
const SCRYPT_PREFIX = 'scrypt';

const EMAIL_TO_USER_CODE: Record<string, string> = {
  'riya.sharma@educrm.local': 'usr_riya',
  'kavya.iyer@educrm.local': 'usr_kavya',
  'devika.menon@educrm.local': 'usr_dev',
  'samarth.rao@educrm.local': 'usr_samarth',
  'vikram.nair@educrm.local': 'usr_vikram',
  'meera.deshmukh@educrm.local': 'usr_manager',
  'anjali.menon@educrm.local': 'usr_manager',
  'arjun.verma@educrm.local': 'usr_arjun',
};

export function hashPassword(rawPassword: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(rawPassword, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
  return `${SCRYPT_PREFIX}:${salt.toString('base64url')}:${derived.toString('base64url')}`;
}

export function verifyPassword(provided: string, storedHash: string): boolean {
  if (typeof provided !== 'string' || provided.length === 0) {
    return false;
  }
  const parts = storedHash.split(':');
  if (parts.length !== 3 || parts[0] !== SCRYPT_PREFIX) {
    return false;
  }
  const saltB64 = parts[1];
  const hashB64 = parts[2];
  if (!saltB64 || !hashB64) {
    return false;
  }
  try {
    const salt = Buffer.from(saltB64, 'base64url');
    const expected = Buffer.from(hashB64, 'base64url');
    if (salt.byteLength < 8 || expected.byteLength !== SCRYPT_KEYLEN) {
      return false;
    }
    const actual = scryptSync(provided, salt, SCRYPT_KEYLEN, SCRYPT_PARAMS);
    return actual.byteLength === expected.byteLength && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function isValidScryptHash(value: string): boolean {
  const parts = value.split(':');
  return parts.length === 3 && parts[0] === SCRYPT_PREFIX && Boolean(parts[1]) && Boolean(parts[2]);
}

export function resolveUserCode(identifier: string): string {
  const normalized = identifier.trim().toLowerCase();
  return EMAIL_TO_USER_CODE[normalized] ?? normalized;
}
