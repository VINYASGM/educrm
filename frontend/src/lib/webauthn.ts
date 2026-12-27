import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  WebAuthnError,
} from '@simplewebauthn/browser';
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialCreationOptionsJSON,
  PublicKeyCredentialRequestOptionsJSON,
  RegistrationResponseJSON,
} from '@simplewebauthn/browser';
import {
  ApiError,
  type AuthSessionResponse,
  type BootstrapSessionResponse,
  type EduCrmApiClient,
  type EnrolledDeviceResponse,
} from '@/services/apiClient';

export interface WebAuthnCeremonyDeps {
  authenticate?: (args: {
    optionsJSON: PublicKeyCredentialRequestOptionsJSON;
  }) => Promise<AuthenticationResponseJSON>;
  register?: (args: {
    optionsJSON: PublicKeyCredentialCreationOptionsJSON;
  }) => Promise<RegistrationResponseJSON>;
}

export function isWebAuthnSupported(): boolean {
  return browserSupportsWebAuthn();
}

export async function loginWithPasskey(
  api: Pick<EduCrmApiClient, 'getWebAuthnLoginOptions' | 'verifyWebAuthnLogin'>,
  userCode: string,
  deps: WebAuthnCeremonyDeps = {},
): Promise<AuthSessionResponse> {
  const authenticate = deps.authenticate ?? startAuthentication;
  const { challengeId, options } = await api.getWebAuthnLoginOptions(userCode);
  const response = await authenticate({ optionsJSON: options });
  return api.verifyWebAuthnLogin({ challengeId, response });
}

export async function enrolPasskey(
  api: Pick<EduCrmApiClient, 'getWebAuthnRegisterOptions' | 'verifyWebAuthnRegister'>,
  label: string,
  deps: WebAuthnCeremonyDeps = {},
): Promise<EnrolledDeviceResponse> {
  const register = deps.register ?? startRegistration;
  const { challengeId, options } = await api.getWebAuthnRegisterOptions();
  const response = await register({ optionsJSON: options });
  return api.verifyWebAuthnRegister({ challengeId, label, response });
}

export async function bootstrapPasskey(
  api: Pick<EduCrmApiClient, 'getWebAuthnBootstrapOptions' | 'verifyWebAuthnBootstrap'>,
  input: { userCode: string; bootstrapToken: string; label: string },
  deps: WebAuthnCeremonyDeps = {},
): Promise<BootstrapSessionResponse> {
  const register = deps.register ?? startRegistration;
  const { challengeId, options } = await api.getWebAuthnBootstrapOptions({
    userCode: input.userCode,
    bootstrapToken: input.bootstrapToken,
  });
  const response = await register({ optionsJSON: options });
  return api.verifyWebAuthnBootstrap({
    challengeId,
    bootstrapToken: input.bootstrapToken,
    label: input.label,
    response,
  });
}

export function formatPasskeyError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.type.endsWith('/synced-passkey-rejected')) {
      return 'Synced cloud passkeys are not allowed. Use a hardware-bound security key or device TPM.';
    }
    if (error.type.endsWith('/ip-not-allowlisted')) {
      return 'Sign-in blocked: this network is outside the approved office IP allowlist and no Emergency Failover Pass is active.';
    }
    if (error.type.endsWith('/webauthn-challenge-invalid')) {
      return 'Passkey challenge expired. Please try again.';
    }
    if (error.type.endsWith('/unauthorized')) {
      return 'No active passkey is enrolled for this account yet. Enrol this workstation passkey first.';
    }
    if (error.type.endsWith('/bootstrap-disabled')) {
      return 'First-time passkey bootstrap is disabled on this server.';
    }
    if (error.type.endsWith('/bootstrap-token-invalid')) {
      return 'Invalid bootstrap token. Check the server PASSKEY_BOOTSTRAP_TOKEN value.';
    }
    if (error.type.endsWith('/passkey-already-enrolled')) {
      return 'This account already has an active passkey. Use standard passkey sign-in instead.';
    }
    return error.detail || 'Passkey request failed.';
  }

  if (error instanceof WebAuthnError) {
    if (error.code === 'ERROR_CEREMONY_ABORTED' || error.name === 'NotAllowedError') {
      return 'Passkey prompt was cancelled or timed out. Try again when ready.';
    }
    if (error.code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') {
      return 'This passkey is already registered on this account.';
    }
    if (error.code === 'ERROR_PASSTHROUGH_SEE_CAUSE_PROPERTY') {
      return 'Your browser could not complete the passkey prompt.';
    }
    return error.message || 'Passkey verification could not start on this browser.';
  }

  if (error instanceof DOMException && error.name === 'NotAllowedError') {
    return 'Passkey prompt was cancelled or timed out. Try again when ready.';
  }

  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }

  return 'Passkey verification failed. Please try again.';
}
