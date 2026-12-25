'use client';

export function base64UrlToUint8Array(value: string): Uint8Array {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((value.length + 3) % 4);
  const raw = atob(padded);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i += 1) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

export function arrayBufferToBase64Url(buffer: ArrayBuffer | Uint8Array | null | undefined): string {
  if (!buffer) return '';
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export interface PasskeyAssertionResult {
  credentialId: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
}

export async function performPasskeyAssertion(params: {
  challenge: string;
  allowCredentials?: Array<{ credentialId: string; transports?: string[] }>;
}): Promise<PasskeyAssertionResult> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential || !navigator.credentials) {
    throw new Error('Passkeys / biométrie WebAuthn non disponibles sur ce navigateur.');
  }

  const allow = params.allowCredentials?.map((item) => ({
    type: 'public-key' as const,
    id: base64UrlToUint8Array(item.credentialId) as BufferSource,
    transports: item.transports as AuthenticatorTransport[] | undefined,
  }));

  const credential = (await navigator.credentials.get({
    publicKey: {
      challenge: base64UrlToUint8Array(params.challenge) as BufferSource,
      ...(allow && allow.length > 0 ? { allowCredentials: allow } : {}),
      userVerification: 'preferred',
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;

  if (!credential) {
    throw new Error('Vérification biométrique ou Passkey annulée.');
  }

  const response = credential.response as AuthenticatorAssertionResponse;
  return {
    credentialId: credential.id,
    clientDataJSON: arrayBufferToBase64Url(response.clientDataJSON),
    authenticatorData: arrayBufferToBase64Url(response.authenticatorData),
    signature: arrayBufferToBase64Url(response.signature),
  };
}
