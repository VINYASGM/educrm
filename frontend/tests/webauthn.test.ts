import { WebAuthnError } from '@simplewebauthn/browser';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '@/services/apiClient';
import { bootstrapPasskey, enrolPasskey, formatPasskeyError, loginWithPasskey } from '@/lib/webauthn';

const SAMPLE_AUTH_OPTIONS = {
  challenge: 'chal-login-1',
  rpId: 'localhost',
  userVerification: 'required' as const,
};

const SAMPLE_AUTH_RESPONSE = {
  id: 'cred-1',
  rawId: 'cred-1',
  type: 'public-key' as const,
  response: {
    clientDataJSON: 'Y2xpZW50',
    authenticatorData: 'YXV0aA',
    signature: 'c2ln',
  },
  clientExtensionResults: {},
};

const SAMPLE_REG_OPTIONS = {
  challenge: 'chal-reg-1',
  rp: { id: 'localhost', name: 'EduCRM' },
  user: { id: 'dXNyXzE', name: 'usr_riya', displayName: 'Riya Sharma' },
  pubKeyCredParams: [{ alg: -7, type: 'public-key' as const }],
};

const SAMPLE_REG_RESPONSE = {
  id: 'cred-new',
  rawId: 'cred-new',
  type: 'public-key' as const,
  response: {
    clientDataJSON: 'Y2xpZW50',
    attestationObject: 'YXR0ZXN0',
  },
  clientExtensionResults: {},
};

describe('webauthn client helper', () => {
  it('completes login options -> startAuthentication -> login verify', async () => {
    const getWebAuthnLoginOptions = vi.fn(async () => ({
      challengeId: 'cid-login',
      options: SAMPLE_AUTH_OPTIONS,
    }));
    const authenticate = vi.fn(async () => SAMPLE_AUTH_RESPONSE);
    const verifyWebAuthnLogin = vi.fn(async () => ({
      sessionId: 'sess-1',
      actorId: 'usr-1',
      actorName: 'Riya Sharma',
      role: 'counsellor' as const,
      workstationId: 'BLR-DESK-14',
      egressIpMasked: '103.21.•••.42',
      postureState: 'verified' as const,
      csrfToken: 'csrf-123',
      auditActive: true,
    }));

    const session = await loginWithPasskey(
      { getWebAuthnLoginOptions, verifyWebAuthnLogin },
      'usr_riya',
      { authenticate },
    );

    expect(getWebAuthnLoginOptions).toHaveBeenCalledWith('usr_riya');
    expect(authenticate).toHaveBeenCalledWith({ optionsJSON: SAMPLE_AUTH_OPTIONS });
    expect(verifyWebAuthnLogin).toHaveBeenCalledWith({
      challengeId: 'cid-login',
      response: SAMPLE_AUTH_RESPONSE,
    });
    expect(session.csrfToken).toBe('csrf-123');
  });

  it('completes register options -> startRegistration -> register verify', async () => {
    const getWebAuthnRegisterOptions = vi.fn(async () => ({
      challengeId: 'cid-reg',
      options: SAMPLE_REG_OPTIONS,
    }));
    const register = vi.fn(async () => SAMPLE_REG_RESPONSE);
    const verifyWebAuthnRegister = vi.fn(async () => ({
      deviceId: 'dev-1',
      label: 'BLR-DESK-14',
      passkeyType: 'Hardware WebAuthn' as const,
      ipMasked: '103.21.•••.42',
      status: 'active' as const,
    }));

    const device = await enrolPasskey(
      { getWebAuthnRegisterOptions, verifyWebAuthnRegister },
      'BLR-DESK-14',
      { register },
    );

    expect(getWebAuthnRegisterOptions).toHaveBeenCalledTimes(1);
    expect(register).toHaveBeenCalledWith({ optionsJSON: SAMPLE_REG_OPTIONS });
    expect(verifyWebAuthnRegister).toHaveBeenCalledWith({
      challengeId: 'cid-reg',
      label: 'BLR-DESK-14',
      response: SAMPLE_REG_RESPONSE,
    });
    expect(device.deviceId).toBe('dev-1');
  });

  it('maps RFC 9457 WebAuthn errors and ceremony cancellations to clear messages', () => {
    expect(
      formatPasskeyError(
        new ApiError({
          status: 403,
          type: '/problems/synced-passkey-rejected',
          title: 'Forbidden',
          detail: 'Synced passkeys rejected',
        }),
      ),
    ).toMatch(/hardware-bound/i);

    expect(
      formatPasskeyError(
        new ApiError({
          status: 403,
          type: '/problems/ip-not-allowlisted',
          title: 'Forbidden',
          detail: 'IP blocked',
        }),
      ),
    ).toMatch(/office IP allowlist/i);

    expect(
      formatPasskeyError(
        new ApiError({
          status: 401,
          type: '/problems/unauthorized',
          title: 'Unauthorized',
          detail: 'No active passkey',
        }),
      ),
    ).toMatch(/No active passkey is enrolled/i);

    expect(
      formatPasskeyError(
        new WebAuthnError({
          message: 'Aborted',
          code: 'ERROR_CEREMONY_ABORTED',
          cause: new Error('cancelled'),
        }),
      ),
    ).toMatch(/cancelled or timed out/i);
  });

  it('completes bootstrap options -> startRegistration -> bootstrap verify and maps bootstrap errors', async () => {
    const getWebAuthnBootstrapOptions = vi.fn(async () => ({
      challengeId: 'cid-boot',
      options: SAMPLE_REG_OPTIONS,
    }));
    const register = vi.fn(async () => SAMPLE_REG_RESPONSE);
    const verifyWebAuthnBootstrap = vi.fn(async () => ({
      deviceId: 'dev-boot',
      label: 'BLR-DESK-14',
      passkeyType: 'Platform TPM' as const,
      ipMasked: '103.21.•••.42',
      status: 'active' as const,
      sessionId: 'sess-boot',
      actorId: 'usr-1',
      actorName: 'Riya Sharma',
      role: 'counsellor' as const,
      workstationId: 'BLR-DESK-14',
      egressIpMasked: '103.21.•••.42',
      postureState: 'verified' as const,
      csrfToken: 'csrf-boot',
      auditActive: true,
    }));

    const session = await bootstrapPasskey(
      { getWebAuthnBootstrapOptions, verifyWebAuthnBootstrap },
      { userCode: 'usr_riya', bootstrapToken: 'tok-secret-123', label: 'BLR-DESK-14' },
      { register },
    );

    expect(getWebAuthnBootstrapOptions).toHaveBeenCalledWith({
      userCode: 'usr_riya',
      bootstrapToken: 'tok-secret-123',
    });
    expect(session.csrfToken).toBe('csrf-boot');
    expect(
      formatPasskeyError(
        new ApiError({
          status: 409,
          type: '/problems/passkey-already-enrolled',
          title: 'Conflict',
          detail: 'Already enrolled',
        }),
      ),
    ).toMatch(/already has an active passkey/i);
  });
});
