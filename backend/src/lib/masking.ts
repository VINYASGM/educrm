import type { MaskedEmail, MaskedGovtId, MaskedPhone } from '../types/identity.js';
import { asMaskedEmail, asMaskedGovtId, asMaskedPhone } from '../types/identity.js';

const BULLET = '•';

export function maskPhone(raw: string): MaskedPhone {
  const digits = (raw ?? '').replace(/\D/g, '');
  if (digits.length === 0) {
    return asMaskedPhone(`+91 ${BULLET.repeat(10)}`);
  }

  let national = digits;
  if (digits.length === 12 && digits.startsWith('91')) {
    national = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith('0')) {
    national = digits.slice(1);
  } else if (digits.length === 14 && digits.startsWith('0091')) {
    national = digits.slice(4);
  }

  if (national.length < 4) {
    return asMaskedPhone(`+91 ${BULLET.repeat(10)}`);
  }

  return asMaskedPhone(`+91 ${BULLET.repeat(6)}${national.slice(-4)}`);
}

const FALLBACK_MASKED_EMAIL = `${BULLET.repeat(3)}@${BULLET.repeat(3)}`;

export function maskEmail(raw: string): MaskedEmail {
  const trimmed = (raw ?? '').trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    return asMaskedEmail(FALLBACK_MASKED_EMAIL);
  }
  const atIndex = trimmed.lastIndexOf('@');
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1).toLowerCase();
  if (!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain)) {
    return asMaskedEmail(FALLBACK_MASKED_EMAIL);
  }
  const firstChar = Array.from(local)[0];
  if (firstChar === undefined) {
    return asMaskedEmail(FALLBACK_MASKED_EMAIL);
  }
  return asMaskedEmail(`${firstChar.toLowerCase()}${BULLET.repeat(3)}@${domain}`);
}

export type GovtIdKind = 'aadhaar' | 'pan' | 'apaar';

function govtIdLabel(kind: GovtIdKind): string {
  switch (kind) {
    case 'aadhaar':
      return 'Aadhaar';
    case 'pan':
      return 'PAN';
    case 'apaar':
      return 'APAAR';
  }
}

export function maskGovtId(raw: string, kind: GovtIdKind = 'aadhaar'): MaskedGovtId {
  const label = govtIdLabel(kind);
  const cleaned = (raw ?? '').replace(/[\s-]/g, '').toUpperCase();

  if (kind === 'pan') {
    if (!/^[A-Z]{5}\d{4}[A-Z]$/.test(cleaned)) {
      return asMaskedGovtId(`PAN ${BULLET.repeat(4)}`);
    }
    return asMaskedGovtId(`PAN ${BULLET.repeat(8)}${cleaned.slice(-2)}`);
  }

  if (kind === 'apaar') {
    if (!/^\d{12}$/.test(cleaned)) {
      return asMaskedGovtId(`APAAR ${BULLET.repeat(4)}`);
    }
    return asMaskedGovtId(`APAAR ${BULLET.repeat(4)}-${BULLET.repeat(2)}${cleaned.slice(-2)}`);
  }

  if (!/^\d{12}$/.test(cleaned)) {
    return asMaskedGovtId(`${label} ${BULLET.repeat(4)}`);
  }
  return asMaskedGovtId(
    `${label} ${BULLET.repeat(4)}-${BULLET.repeat(4)}-${BULLET.repeat(2)}${cleaned.slice(-2)}`,
  );
}

const FALLBACK_MASKED_IP = `${BULLET.repeat(3)}.${BULLET.repeat(3)}.${BULLET.repeat(3)}.${BULLET.repeat(3)}`;

export function maskIp(raw: string): string {
  const trimmed = (raw ?? '').trim();
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(trimmed);
  if (ipv4) {
    const a = ipv4[1] ?? '';
    const b = ipv4[2] ?? '';
    const d = ipv4[4] ?? '';
    return `${a}.${b}.${BULLET.repeat(3)}.${d}`;
  }
  if (trimmed.includes(':')) {
    const hextets = trimmed.split(':').filter((part) => part.length > 0);
    const first = hextets[0];
    const second = hextets[1];
    if (first !== undefined && second !== undefined) {
      return `${first}:${second}:${BULLET.repeat(4)}`;
    }
  }
  return FALLBACK_MASKED_IP;
}

function collectStrings(value: unknown, out: string[], seen: Set<unknown>, depth: number): void {
  if (depth > 12) {
    return;
  }
  if (typeof value === 'string') {
    out.push(value);
    return;
  }
  if (value === null || typeof value !== 'object') {
    return;
  }
  if (seen.has(value)) {
    return;
  }
  seen.add(value);
  if (Array.isArray(value)) {
    for (const item of value) {
      collectStrings(item, out, seen, depth + 1);
    }
    return;
  }
  if (value instanceof Date) {
    out.push(value.toISOString());
    return;
  }
  if (value instanceof Map) {
    for (const [key, entry] of value.entries()) {
      collectStrings(key, out, seen, depth + 1);
      collectStrings(entry, out, seen, depth + 1);
    }
    return;
  }
  if (value instanceof Set) {
    for (const entry of value.values()) {
      collectStrings(entry, out, seen, depth + 1);
    }
    return;
  }
  for (const [key, entry] of Object.entries(value)) {
    out.push(key);
    collectStrings(entry, out, seen, depth + 1);
  }
}

export function findRawPiiLeaks(payload: unknown, canaries: readonly string[]): string[] {
  const activeCanaries = canaries
    .map((value) => value.trim())
    .filter((value) => value.length >= 4);
  if (activeCanaries.length === 0) {
    return [];
  }

  const strings: string[] = [];
  collectStrings(payload, strings, new Set<unknown>(), 0);
  const haystack = strings.join('\n').toLowerCase();

  const leaked: string[] = [];
  for (const canary of activeCanaries) {
    if (haystack.includes(canary.toLowerCase())) {
      leaked.push(canary);
    }
  }
  return leaked;
}

export function assertNoRawPii(payload: unknown, canaries: readonly string[]): void {
  const leaked = findRawPiiLeaks(payload, canaries);
  if (leaked.length > 0) {
    throw new Error(`Raw PII leak detected (${leaked.length} canary value(s))`);
  }
}
