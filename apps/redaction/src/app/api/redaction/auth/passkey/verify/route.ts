import { NextResponse } from 'next/server';
import { cookies, headers } from 'next/headers';
import { validOrigin } from '@/lib/redaction/rh/api';
import { verifyWebAuthnAssertionSignature } from '@/lib/redaction/rh/user-security-crypto';
import {
  findPasskeyForVerification,
  touchPasskeyLastUsed,
} from '@/lib/redaction/rh/user-security-db';
import {
  allowedWebAuthnOrigins,
  buildAuthenticatedSessionResponse,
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
import { loginRedactionUserByAccount, RedactionAuthError } from '@/lib/redaction/strapi-editor';
import { PASSKEY_LOGIN_CHALLENGE_COOKIE } from '../challenge/route';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') && !validOrigin(request)) {
      return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
    }

    const reqHeaders = await headers();
    const clientAddress = clientAddressFromHeaders(reqHeaders);
    const addrLimit = checkRateLimit(`auth:passkey:ip:${clientAddress}`, 30, 10 * 60 * 1000);
    if (!addrLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives Passkey. Patientez quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(addrLimit) },
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      challenge?: string;
      credentialId?: string;
      clientDataJSON?: string;
      authenticatorData?: string;
      signature?: string;
      remember?: boolean;
    };

    const challenge = typeof body.challenge === 'string' ? body.challenge.trim() : '';
    const credentialId = typeof body.credentialId === 'string' ? body.credentialId.trim() : '';
    const clientDataJSON = typeof body.clientDataJSON === 'string' ? body.clientDataJSON.trim() : '';
    const authenticatorData = typeof body.authenticatorData === 'string' ? body.authenticatorData.trim() : '';
    const signature = typeof body.signature === 'string' ? body.signature.trim() : '';

    if (!challenge || !credentialId || !clientDataJSON || !authenticatorData || !signature) {
      return NextResponse.json({ error: 'Données Passkey incomplètes.' }, { status: 400 });
    }

    const jar = await cookies();
    const signedCookie = jar.get(PASSKEY_LOGIN_CHALLENGE_COOKIE)?.value;
    if (!verifyStatelessChallenge(signedCookie, challenge, 'passkey-login')) {
      return NextResponse.json({ error: 'Défi Passkey expiré ou invalide. Réessayez.' }, { status: 400 });
    }

    const credKey = `auth:passkey:cred:${credentialId.slice(0, 64)}`;
    const credLimit = checkRateLimit(credKey, 10, 10 * 60 * 1000);
    if (!credLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives avec cette Passkey.' },
        { status: 429, headers: rateLimitHeaders(credLimit) },
      );
    }
    const persistent = await checkPersistentAuthRateLimit(credKey, 10, 10 * 60 * 1000);
    if (persistent && !persistent.allowed) {
      return NextResponse.json(
        { error: 'Passkey temporairement bloquée après plusieurs échecs.' },
        { status: 429, headers: rateLimitHeaders(persistent) },
      );
    }

    const record = await findPasskeyForVerification(credentialId);
    if (!record) {
      return NextResponse.json(
        { error: 'Aucune Passkey reconnue pour cet appareil. Connectez-vous d’abord pour l’enregistrer dans Paramètres > Passkeys.' },
        { status: 401 },
      );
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
      return NextResponse.json(
        { error: verified.error || 'Vérification Passkey refusée.' },
        { status: 401 },
      );
    }

    const { jwt, user } = await loginRedactionUserByAccount(record.accountId, record.accountEmail);
    await touchPasskeyLastUsed(record.id);
    resetRateLimit(credKey);
    await resetPersistentAuthRateLimit(credKey);

    const response = buildAuthenticatedSessionResponse({
      jwt,
      user,
      remember: body.remember !== false,
      request,
    });
    response.cookies.delete(PASSKEY_LOGIN_CHALLENGE_COOKIE);
    return response;
  } catch (error) {
    if (error instanceof RedactionAuthError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    console.error('[auth/passkey/verify] error:', error);
    return NextResponse.json({ error: 'Erreur lors de la connexion par Passkey.' }, { status: 500 });
  }
}
