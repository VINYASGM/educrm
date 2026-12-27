import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import type { OpaqueLeadToken } from '../types/identity.js';
import { asLeadToken } from '../types/identity.js';

const AES_ALGORITHM = 'aes-256-gcm';
const AES_KEY_BYTES = 32;
const GCM_IV_BYTES = 12;
const GCM_TAG_BYTES = 16;
const MIN_HMAC_KEY_BYTES = 32;
const KEY_VERSION_PATTERN = /^[A-Za-z0-9_-]{1,16}$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9_-]*$/;

export type KeyMaterial = Buffer | Uint8Array | string;

export interface EncryptionKeyring {
  activeKeyVersion: string;
  keys: Readonly<Record<string, KeyMaterial>>;
}

export interface EncryptedField {
  keyVersion: string;
  ciphertext: string;
}

export class CryptoError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CryptoError';
  }
}

function decodeBase64Key(material: KeyMaterial, label: string): Buffer {
  if (typeof material === 'string') {
    if (material.length === 0 || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(material)) {
      throw new CryptoError(`${label} must be base64-encoded`);
    }
    const decoded = Buffer.from(material, 'base64');
    return decoded;
  }
  if (material instanceof Uint8Array) {
    return Buffer.from(material);
  }
  throw new CryptoError(`${label} must be a Buffer or base64 string`);
}

function requireAesKey(material: KeyMaterial): Buffer {
  const key = decodeBase64Key(material, 'PII encryption key');
  if (key.length !== AES_KEY_BYTES) {
    throw new CryptoError(`PII encryption key must be exactly ${AES_KEY_BYTES} bytes`);
  }
  return key;
}

function requireHmacKey(material: KeyMaterial): Buffer {
  const key = decodeBase64Key(material, 'Blind index key');
  if (key.length < MIN_HMAC_KEY_BYTES) {
    throw new CryptoError(`Blind index key must be at least ${MIN_HMAC_KEY_BYTES} bytes`);
  }
  return key;
}

function assertKeyVersion(version: string): void {
  if (!KEY_VERSION_PATTERN.test(version)) {
    throw new CryptoError('Invalid key version label');
  }
}

function resolveEncryptionKey(keyring: EncryptionKeyring, version: string): Buffer {
  assertKeyVersion(version);
  if (!Object.prototype.hasOwnProperty.call(keyring.keys, version)) {
    throw new CryptoError(`No encryption key configured for version "${version}"`);
  }
  const material = keyring.keys[version];
  if (material === undefined) {
    throw new CryptoError(`No encryption key configured for version "${version}"`);
  }
  return requireAesKey(material);
}

function aadFor(version: string): Buffer {
  return Buffer.from(`educrm:pii:${version}`, 'utf8');
}

function decodeCanonicalBase64Url(part: string, label: string): Buffer {
  if (!BASE64URL_PATTERN.test(part)) {
    throw new CryptoError(`Malformed ${label}`);
  }
  const decoded = Buffer.from(part, 'base64url');
  if (decoded.toString('base64url') !== part) {
    throw new CryptoError(`Malformed ${label}`);
  }
  return decoded;
}

export function encryptPii(plaintext: string, keyring: EncryptionKeyring): EncryptedField {
  if (typeof plaintext !== 'string') {
    throw new CryptoError('Plaintext must be a string');
  }
  const version = keyring.activeKeyVersion;
  const key = resolveEncryptionKey(keyring, version);
  const iv = randomBytes(GCM_IV_BYTES);

  try {
    const cipher = createCipheriv(AES_ALGORITHM, key, iv, { authTagLength: GCM_TAG_BYTES });
    cipher.setAAD(aadFor(version));
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return {
      keyVersion: version,
      ciphertext: [iv, authTag, ciphertext].map((part) => part.toString('base64url')).join('.'),
    };
  } catch {
    throw new CryptoError('Encryption failed');
  }
}

export function decryptPii(field: EncryptedField, keyring: EncryptionKeyring): string {
  if (
    field === null ||
    typeof field !== 'object' ||
    typeof field.keyVersion !== 'string' ||
    typeof field.ciphertext !== 'string'
  ) {
    throw new CryptoError('Malformed ciphertext envelope');
  }

  const parts = field.ciphertext.split('.');
  if (parts.length !== 3) {
    throw new CryptoError('Malformed ciphertext envelope');
  }
  const [ivPart, tagPart, ciphertextPart] = parts as [string, string, string];
  const iv = decodeCanonicalBase64Url(ivPart, 'initialization vector');
  const authTag = decodeCanonicalBase64Url(tagPart, 'authentication tag');
  const ciphertext = decodeCanonicalBase64Url(ciphertextPart, 'ciphertext');

  if (iv.length !== GCM_IV_BYTES || authTag.length !== GCM_TAG_BYTES) {
    throw new CryptoError('Malformed ciphertext envelope');
  }

  const key = resolveEncryptionKey(keyring, field.keyVersion);

  try {
    const decipher = createDecipheriv(AES_ALGORITHM, key, iv, { authTagLength: GCM_TAG_BYTES });
    decipher.setAAD(aadFor(field.keyVersion));
    decipher.setAuthTag(authTag);
    const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return plaintext;
  } catch {
    throw new CryptoError('Ciphertext authentication failed');
  }
}

export type PiiKind = 'phone' | 'email' | 'govt_id';

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 0) {
    throw new CryptoError('Cannot normalize an empty phone number');
  }
  if (digits.length === 10) {
    return `+91${digits}`;
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return `+91${digits.slice(1)}`;
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+${digits}`;
  }
  if (digits.length === 13 && digits.startsWith('091')) {
    return `+${digits.slice(1)}`;
  }
  if (digits.length === 14 && digits.startsWith('0091')) {
    return `+${digits.slice(2)}`;
  }
  return `+${digits}`;
}

export function normalizeEmail(raw: string): string {
  const normalized = raw.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new CryptoError('Cannot normalize a malformed email address');
  }
  return normalized;
}

export function normalizeGovtId(raw: string): string {
  const normalized = raw.replace(/[\s-]/g, '').toUpperCase();
  if (normalized.length === 0 || !/^[A-Z0-9]+$/.test(normalized)) {
    throw new CryptoError('Cannot normalize an empty or malformed government ID');
  }
  return normalized;
}

export function normalizePii(kind: PiiKind, raw: string): string {
  switch (kind) {
    case 'phone':
      return normalizePhone(raw);
    case 'email':
      return normalizeEmail(raw);
    case 'govt_id':
      return normalizeGovtId(raw);
  }
}

export function computeBlindIndex(kind: PiiKind, rawValue: string, hmacKey: KeyMaterial): string {
  const key = requireHmacKey(hmacKey);
  const normalized = normalizePii(kind, rawValue);
  return createHmac('sha256', key).update(`${kind}:${normalized}`, 'utf8').digest('hex');
}

const TOKEN_PREFIX_PATTERN = /^[a-z][a-z0-9_]*$/;

export function generateOpaqueToken(prefix: string, byteLength = 16): string {
  if (!TOKEN_PREFIX_PATTERN.test(prefix)) {
    throw new CryptoError('Token prefix must be lowercase alphanumeric/underscore');
  }
  if (!Number.isInteger(byteLength) || byteLength < 12 || byteLength > 64) {
    throw new CryptoError('Token entropy must be between 12 and 64 bytes');
  }
  return `${prefix}_${randomBytes(byteLength).toString('base64url')}`;
}

export function generateLeadToken(): OpaqueLeadToken {
  return asLeadToken(generateOpaqueToken('tok', 16));
}
