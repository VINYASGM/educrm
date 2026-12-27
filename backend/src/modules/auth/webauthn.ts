import { randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { ProblemError } from '../../lib/errors.js';
import { SESSION_COOKIE_NAME } from '../../plugins/authContext.js';

export const WEBAUTHN_RP_NAME = 'EduCRM';
export const CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const MAX_PENDING_CHALLENGES = 1_000;
export const SESSION_TTL_SECONDS = 8 * 60 * 60;

export type ChallengePurpose = 'register' | 'login';

export interface StoredChallenge {
  challenge: string;
  purpose: ChallengePurpose;
  tenantId: string;
  userId: string;
  expiresAt: number;
}

export interface ChallengeStore {
  put(entry: Omit<StoredChallenge, 'expiresAt'>, ttlMs?: number): string;
  consume(challengeId: string, purpose: ChallengePurpose): StoredChallenge | undefined;
}

export function createChallengeStore(
  now: () => number = () => Date.now(),
  maxEntries: number = MAX_PENDING_CHALLENGES,
): ChallengeStore {
  const entries = new Map<string, StoredChallenge>();

  const prune = (ts: number): void => {
    for (const [key, value] of entries) {
      if (value.expiresAt <= ts) {
        entries.delete(key);
      }
    }
    while (entries.size >= maxEntries) {
      const oldestKey = entries.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      entries.delete(oldestKey);
    }
  };

  return {
    put(entry, ttlMs = CHALLENGE_TTL_MS) {
      const ts = now();
      prune(ts);
      const id = randomBytes(18).toString('base64url');
      entries.set(id, { ...entry, expiresAt: ts + ttlMs });
      return id;
    },
    consume(challengeId, purpose) {
      const entry = entries.get(challengeId);
      if (entry === undefined) {
        return undefined;
      }
      entries.delete(challengeId);
      if (entry.purpose !== purpose || entry.expiresAt <= now()) {
        return undefined;
      }
      return entry;
    },
  };
}

export function encodePublicKey(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

export function decodePublicKey(encoded: string): Uint8Array<ArrayBuffer> {
  const decoded = Buffer.from(encoded, 'base64url');
  const copy = new Uint8Array(new ArrayBuffer(decoded.byteLength));
  copy.set(decoded);
  return copy;
}

export function maskClientIp(rawIp: string): string {
  const trimmed = rawIp.trim();
  const normalized = trimmed.toLowerCase().startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
  const family = isIP(normalized);
  if (family === 4) {
    const octets = normalized.split('.');
    return `${octets[0]}.${octets[1]}.•••.${octets[3]}`;
  }
  if (family === 6) {
    const groups = normalized.split(':');
    return `${groups[0] || '0'}:••••:${groups[groups.length - 1] || '0'}`;
  }
  return 'unknown';
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function buildSessionCookie(
  token: string,
  maxAgeSeconds: number = SESSION_TTL_SECONDS,
  secure: boolean = true,
): string {
  const parts = [
    `${SESSION_COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export async function buildRegistrationOptions(input: {
  rpId: string;
  userId: string;
  userCode: string;
  userName: string;
  existingCredentialIds: readonly string[];
}) {
  return generateRegistrationOptions({
    rpName: WEBAUTHN_RP_NAME,
    rpID: input.rpId,
    userID: new TextEncoder().encode(input.userId),
    userName: input.userCode,
    userDisplayName: input.userName,
    attestationType: 'none',
    timeout: 60_000,
    authenticatorSelection: {
      residentKey: 'preferred',
      userVerification: 'required',
    },
    excludeCredentials: input.existingCredentialIds.map((id) => ({ id })),
  });
}

export interface VerifiedPasskeyRegistration {
  credentialId: string;
  publicKeyB64: string;
  counter: number;
  passkeyType: 'Hardware WebAuthn' | 'Platform TPM';
}

export async function verifyPasskeyRegistration(input: {
  response: RegistrationResponseJSON;
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
  rejectBackedUp?: boolean;
}): Promise<VerifiedPasskeyRegistration> {
  let verification;
  try {
    verification = await verifyRegistrationResponse({
      response: input.response,
      expectedChallenge: input.expectedChallenge,
      expectedOrigin: input.expectedOrigin,
      expectedRPID: input.expectedRpId,
      requireUserPresence: true,
      requireUserVerification: true,
    });
  } catch {
    throw new ProblemError(401, 'webauthn-verification-failed', 'Passkey registration failed verification.');
  }

  if (!verification.verified || verification.registrationInfo === undefined) {
    throw new ProblemError(401, 'webauthn-verification-failed', 'Passkey registration failed verification.');
  }

  const info = verification.registrationInfo;
  if ((input.rejectBackedUp ?? true) && info.credentialBackedUp) {
    throw new ProblemError(
      403,
      'synced-passkey-rejected',
      'Only non-synced hardware-bound passkeys are permitted for EduCRM workstations.',
    );
  }

  const passkeyType =
    info.credentialDeviceType === 'singleDevice' &&
    input.response.authenticatorAttachment === 'platform'
      ? 'Platform TPM'
      : 'Hardware WebAuthn';

  return {
    credentialId: info.credential.id,
    publicKeyB64: encodePublicKey(info.credential.publicKey),
    counter: info.credential.counter,
    passkeyType,
  };
}

export async function buildAuthenticationOptions(input: {
  rpId: string;
  allowCredentialIds: readonly string[];
}) {
  return generateAuthenticationOptions({
    rpID: input.rpId,
    timeout: 60_000,
    userVerification: 'required',
    allowCredentials: input.allowCredentialIds.map((id) => ({ id })),
  });
}

export async function verifyPasskeyAuthentication(input: {
  response: AuthenticationResponseJSON;
  expectedChallenge: string;
  expectedOrigin: string;
  expectedRpId: string;
  credentialId: string;
  publicKeyB64: string;
  counter: number;
}): Promise<{ verified: true; newCounter: number }> {
  let verification;
  try {
    verification = await verifyAuthenticationResponse({
      response: input.response,
      expectedChallenge: input.expectedChallenge,
      expectedOrigin: input.expectedOrigin,
      expectedRPID: input.expectedRpId,
      requireUserVerification: true,
      credential: {
        id: input.credentialId,
        publicKey: decodePublicKey(input.publicKeyB64),
        counter: input.counter,
      },
    });
  } catch {
    throw new ProblemError(401, 'webauthn-verification-failed', 'Passkey authentication failed verification.');
  }

  if (!verification.verified) {
    throw new ProblemError(401, 'webauthn-verification-failed', 'Passkey authentication failed verification.');
  }

  return {
    verified: true,
    newCounter: verification.authenticationInfo.newCounter,
  };
}
