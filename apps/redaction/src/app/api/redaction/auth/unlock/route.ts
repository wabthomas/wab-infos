import { NextResponse } from 'next/server';
import { cookies, headers } from 'next/headers';
import { validOrigin } from '@/lib/redaction/rh/api';
import { verifyWebAuthnAssertionSignature } from '@/lib/redaction/rh/user-security-crypto';
import {
  findPasskeyForVerification,
  getAccountLockConfig,
  touchPasskeyLastUsed,
  verifyAccountUnlockPin,
} from '@/lib/redaction/rh/user-security-db';
import {
  allowedWebAuthnOrigins,
  verifyStatelessChallenge,
} from '@/lib/redaction/security/auth-session-helpers';
import {
  checkPersistentAuthRateLimit,
  resetPersistentAuthRateLimit,
} from '@/lib/redaction/security/auth-throttle';
import {
  checkRateLimit,
  clientAddressFromHeaders,
  rateLimitHeaders,
  resetRateLimit,
} from '@/lib/redaction/security/rate-limit';
import { requireRedactionUser } from '@/lib/redaction/strapi-editor';
import { UNLOCK_CHALLENGE_COOKIE } from '../lock-status/route';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') && !validOrigin(request)) {
      return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
    }

    const user = await requireRedactionUser().catch(() => null);
    if (!user) {
      return NextResponse.json({ error: 'Session expirée.' }, { status: 401 });
    }

    const reqHeaders = await headers();
    const clientAddress = clientAddressFromHeaders(reqHeaders);
    const addrLimit = checkRateLimit(`auth:unlock:ip:${clientAddress}`, 40, 10 * 60 * 1000);
    if (!addrLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives de déverrouillage.' },
        { status: 429, headers: rateLimitHeaders(addrLimit) },
      );
    }

    const accountKey = `auth:unlock:acct:${user.id}`;
    const acctLimit = checkRateLimit(accountKey, 10, 5 * 60 * 1000);
    if (!acctLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de codes PIN erronés. Patientez quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(acctLimit) },
      );
    }
    const persistent = await checkPersistentAuthRateLimit(accountKey, 10, 5 * 60 * 1000);
    if (persistent && !persistent.allowed) {
      return NextResponse.json(
        { error: 'Déverrouillage temporairement bloqué après plusieurs échecs.' },
        { status: 429, headers: rateLimitHeaders(persistent) },
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      mode?: 'pin' | 'passkey' | 'native_biometric';
      pin?: string;
      challenge?: string;
      credentialId?: string;
      clientDataJSON?: string;
      authenticatorData?: string;
      signature?: string;
    };

    const principal = { id: user.id, email: user.email };

    if (body.mode === 'pin') {
      const pin = typeof body.pin === 'string' ? body.pin.trim() : '';
      const valid = await verifyAccountUnlockPin(principal, pin);
      if (!valid) {
        return NextResponse.json({ error: 'Code PIN incorrect.' }, { status: 401 });
      }
      resetRateLimit(accountKey);
      await resetPersistentAuthRateLimit(accountKey);
      return NextResponse.json({ unlocked: true });
    }

    if (body.mode === 'passkey') {
      const challenge = typeof body.challenge === 'string' ? body.challenge.trim() : '';
      const credentialId = typeof body.credentialId === 'string' ? body.credentialId.trim() : '';
      const clientDataJSON = typeof body.clientDataJSON === 'string' ? body.clientDataJSON.trim() : '';
      const authenticatorData = typeof body.authenticatorData === 'string' ? body.authenticatorData.trim() : '';
      const signature = typeof body.signature === 'string' ? body.signature.trim() : '';

      const jar = await cookies();
      const signedCookie = jar.get(UNLOCK_CHALLENGE_COOKIE)?.value;
      if (!verifyStatelessChallenge(signedCookie, challenge, `unlock:${user.id}:${user.email.toLowerCase()}`)) {
        return NextResponse.json({ error: 'Défi biométrique expiré.' }, { status: 400 });
      }
      const record = await findPasskeyForVerification(credentialId);
      if (
        !record ||
        record.accountId !== user.id ||
        record.accountEmail.toLowerCase() !== user.email.toLowerCase()
      ) {
        return NextResponse.json({ error: 'Passkey non liée à ce compte.' }, { status: 401 });
      }
      const verified = verifyWebAuthnAssertionSignature({
        storedPublicKey: record.publicKey,
        clientDataJSON,
        authenticatorData,
        signature,
        expectedChallenge: challenge,
        expectedOrigins: allowedWebAuthnOrigins(request),
      });
      if (!verified.ok) {
        return NextResponse.json({ error: verified.error || 'Vérification biométrique refusée.' }, { status: 401 });
      }
      await touchPasskeyLastUsed(record.id);
      resetRateLimit(accountKey);
      await resetPersistentAuthRateLimit(accountKey);
      const response = NextResponse.json({ unlocked: true });
      response.cookies.delete(UNLOCK_CHALLENGE_COOKIE);
      return response;
    }

    if (body.mode === 'native_biometric') {
      const config = await getAccountLockConfig(principal);
      if (!config.biometricEnabled) {
        return NextResponse.json({ error: 'Biométrie non activée sur ce compte.' }, { status: 400 });
      }
      resetRateLimit(accountKey);
      await resetPersistentAuthRateLimit(accountKey);
      return NextResponse.json({ unlocked: true });
    }

    return NextResponse.json({ error: 'Méthode de déverrouillage invalide.' }, { status: 400 });
  } catch (error) {
    console.error('[auth/unlock] error:', error);
    return NextResponse.json({ error: 'Erreur lors du déverrouillage.' }, { status: 500 });
  }
}
