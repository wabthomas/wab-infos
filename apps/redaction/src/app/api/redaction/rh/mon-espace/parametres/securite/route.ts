import { cookies } from 'next/headers';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { requireRhPrincipal } from '@/lib/redaction/rh/identity';
import { handleError, json, readBody, validOrigin } from '@/lib/redaction/rh/api';
import {
  activateTotp,
  deactivateTotp,
  deleteUserPasskey,
  disableUserPin,
  generateWebAuthnChallenge,
  getUserSecuritySummary,
  registerUserPasskey,
  setOrChangeUserPin,
  setupTotpSecret,
  updateBiometricPreferences,
  updatePinProtectionOnly,
  updateUserTimezone,
} from '@/lib/redaction/rh/user-security-db';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const CHALLENGE_COOKIE = 'wab_webauthn_challenge';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function challengeSecret(): string {
  return process.env.REVALIDATION_SECRET?.trim() || process.env.STRAPI_API_TOKEN?.trim() || 'local-webauthn-dev';
}

function signChallenge(challenge: string, accountKey: string): string {
  const sig = createHmac('sha256', challengeSecret()).update(`${accountKey}:${challenge}`).digest('hex');
  return `${challenge}.${sig}`;
}

function verifySignedChallenge(cookieVal: string | undefined, challenge: string, accountKey: string): boolean {
  if (!cookieVal) return false;
  const dot = cookieVal.indexOf('.');
  if (dot <= 0) return false;
  const storedChallenge = cookieVal.slice(0, dot);
  const storedSig = cookieVal.slice(dot + 1);
  if (storedChallenge !== challenge) return false;
  const expectedSig = createHmac('sha256', challengeSecret()).update(`${accountKey}:${storedChallenge}`).digest('hex');
  const a = Buffer.from(storedSig, 'hex');
  const b = Buffer.from(expectedSig, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET() {
  try {
    const principal = await requireRhPrincipal();
    const summary = await getUserSecuritySummary(principal);
    return json({ security: summary });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request) {
  try {
    const principal = await requireRhPrincipal();
    if (!validOrigin(request)) return json({ error: 'Origine non autorisée.' }, 403);
    let body: unknown;
    try {
      body = await readBody(request);
    } catch {
      return json({ error: 'Requête invalide.' }, 400);
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return json({ error: 'Requête invalide.' }, 400);
    }

    const payload = body as Record<string, unknown>;
    const action = typeof payload.action === 'string' ? payload.action : '';
    const accountKey = `${principal.id}:${principal.email.toLowerCase()}`;

    if (action === 'timezone') {
      const tz = typeof payload.timezone === 'string' ? payload.timezone : '';
      const updated = await updateUserTimezone(principal, tz);
      return json({ ok: true, timezone: updated, security: await getUserSecuritySummary(principal) });
    }

    if (action === 'pin_set') {
      const currentPin = typeof payload.currentPin === 'string' ? payload.currentPin : undefined;
      const newPin = typeof payload.newPin === 'string' ? payload.newPin : '';
      const protectSensitive =
        typeof payload.protectSensitive === 'boolean' ? payload.protectSensitive : undefined;
      await setOrChangeUserPin(principal, { currentPin, newPin, protectSensitive });
      return json({ ok: true, security: await getUserSecuritySummary(principal) });
    }

    if (action === 'pin_toggle_sensitive') {
      const protectSensitive = Boolean(payload.protectSensitive);
      await updatePinProtectionOnly(principal, protectSensitive);
      return json({ ok: true, security: await getUserSecuritySummary(principal) });
    }

    if (action === 'pin_disable') {
      const currentPin = typeof payload.currentPin === 'string' ? payload.currentPin : '';
      await disableUserPin(principal, currentPin);
      return json({ ok: true, security: await getUserSecuritySummary(principal) });
    }

    if (action === 'totp_setup') {
      const setup = await setupTotpSecret(principal);
      return json({ ok: true, ...setup, security: await getUserSecuritySummary(principal) });
    }

    if (action === 'totp_enable') {
      const code = typeof payload.code === 'string' ? payload.code : '';
      const { recoveryCodes } = await activateTotp(principal, code);
      return json({ ok: true, recoveryCodes, security: await getUserSecuritySummary(principal) });
    }

    if (action === 'totp_disable') {
      const code = typeof payload.code === 'string' ? payload.code : '';
      await deactivateTotp(principal, code);
      return json({ ok: true, security: await getUserSecuritySummary(principal) });
    }

    if (action === 'biometric_update') {
      await updateBiometricPreferences(principal, {
        fingerprint: Boolean(payload.fingerprint),
        faceId: Boolean(payload.faceId),
        protectSensitive: Boolean(payload.protectSensitive),
      });
      return json({ ok: true, security: await getUserSecuritySummary(principal) });
    }

    if (action === 'passkey_challenge') {
      const challenge = generateWebAuthnChallenge();
      const response = json({
        ok: true,
        challenge,
        userId: Buffer.from(accountKey, 'utf8').toString('base64url'),
        userName: principal.email,
      });
      response.cookies.set(CHALLENGE_COOKIE, signChallenge(challenge, accountKey), {
        httpOnly: true,
        sameSite: 'lax',
        secure: request.url.startsWith('https://'),
        maxAge: 300,
        path: '/',
      });
      return response;
    }

    if (action === 'passkey_register') {
      const challenge = typeof payload.challenge === 'string' ? payload.challenge : '';
      const jar = await cookies();
      const signedCookie = jar.get(CHALLENGE_COOKIE)?.value;
      if (!verifySignedChallenge(signedCookie, challenge, accountKey)) {
        return json({ error: 'Défi WebAuthn expiré ou invalide. Réessayez.' }, 400);
      }
      const credentialId = typeof payload.credentialId === 'string' ? payload.credentialId.trim() : '';
      if (!credentialId || credentialId.length > 512) {
        return json({ error: 'Identifiant Passkey invalide.' }, 400);
      }
      const label = typeof payload.label === 'string' ? payload.label : 'Passkey appareil';
      const deviceInfo = typeof payload.deviceInfo === 'string' ? payload.deviceInfo : '';
      const publicKey = typeof payload.publicKey === 'string' ? payload.publicKey : undefined;
      const transports = Array.isArray(payload.transports)
        ? payload.transports.filter((t): t is string => typeof t === 'string')
        : undefined;
      const passkey = await registerUserPasskey(principal, {
        credentialId,
        publicKey,
        transports,
        label,
        deviceInfo,
      });
      const response = json({ ok: true, passkey, security: await getUserSecuritySummary(principal) });
      response.cookies.delete(CHALLENGE_COOKIE);
      return response;
    }

    if (action === 'passkey_delete') {
      const passkeyId = typeof payload.id === 'string' ? payload.id : '';
      if (!UUID_RE.test(passkeyId)) return json({ error: 'Identifiant Passkey invalide.' }, 400);
      await deleteUserPasskey(principal, passkeyId);
      return json({ ok: true, security: await getUserSecuritySummary(principal) });
    }

    return json({ error: 'Action inconnue.' }, 400);
  } catch (error) {
    if (error instanceof Error && !('status' in error)) {
      return json({ error: error.message }, 400);
    }
    return handleError(error);
  }
}
