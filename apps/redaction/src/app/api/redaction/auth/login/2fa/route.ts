import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { validOrigin } from '@/lib/redaction/rh/api';
import { verifyRedactionUser } from '@/lib/redaction/strapi-editor';
import { openPendingTwoFactorToken } from '@/lib/redaction/rh/user-security-crypto';
import { verifyUserTwoFactorLogin } from '@/lib/redaction/rh/user-security-db';
import {
  buildAuthenticatedSessionResponse,
  getAuthSigningSecret,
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

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const WINDOW_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS_PER_ACCOUNT = 8;
const MAX_ATTEMPTS_PER_ADDRESS = 40;

export async function POST(request: Request) {
  try {
    if (request.headers.get('origin') && !validOrigin(request)) {
      return NextResponse.json({ error: 'Origine non autorisée' }, { status: 403 });
    }

    const reqHeaders = await headers();
    const clientAddress = clientAddressFromHeaders(reqHeaders);
    const addrLimit = checkRateLimit(`auth:2fa:ip:${clientAddress}`, MAX_ATTEMPTS_PER_ADDRESS, WINDOW_MS);
    if (!addrLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de tentatives 2FA. Veuillez patienter avant de réessayer.' },
        { status: 429, headers: rateLimitHeaders(addrLimit) },
      );
    }

    const body = (await request.json().catch(() => ({}))) as {
      challengeToken?: string;
      code?: string;
    };
    const challengeToken = typeof body.challengeToken === 'string' ? body.challengeToken.trim() : '';
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    if (!challengeToken || !code) {
      return NextResponse.json({ error: 'Code 2FA requis.' }, { status: 400 });
    }

    const pending = openPendingTwoFactorToken(challengeToken, getAuthSigningSecret());
    if (!pending) {
      return NextResponse.json(
        { error: 'Session de vérification 2FA expirée. Reconnectez-vous.' },
        { status: 401 },
      );
    }

    const accountKey = `auth:2fa:acct:${pending.email}`;
    const acctLimit = checkRateLimit(accountKey, MAX_ATTEMPTS_PER_ACCOUNT, WINDOW_MS);
    if (!acctLimit.allowed) {
      return NextResponse.json(
        { error: 'Trop de codes 2FA invalides. Patientez quelques minutes.' },
        { status: 429, headers: rateLimitHeaders(acctLimit) },
      );
    }
    const persistent = await checkPersistentAuthRateLimit(accountKey, MAX_ATTEMPTS_PER_ACCOUNT, WINDOW_MS);
    if (persistent && !persistent.allowed) {
      return NextResponse.json(
        { error: 'Compte temporairement verrouillé après plusieurs essais 2FA invalides.' },
        { status: 429, headers: rateLimitHeaders(persistent) },
      );
    }

    const valid = await verifyUserTwoFactorLogin(pending.userId, pending.email, code);
    if (!valid) {
      return NextResponse.json({ error: 'Code d’authentification à 6 chiffres ou code de secours invalide.' }, { status: 401 });
    }

    const user = await verifyRedactionUser(pending.jwt);
    if (!user) {
      return NextResponse.json({ error: 'Session CMS expirée. Veuillez recommencer.' }, { status: 401 });
    }

    resetRateLimit(accountKey);
    await resetPersistentAuthRateLimit(accountKey);

    return buildAuthenticatedSessionResponse({
      jwt: pending.jwt,
      user,
      remember: pending.remember,
      request,
    });
  } catch (error) {
    console.error('[auth/login/2fa] error:', error);
    return NextResponse.json({ error: 'Erreur lors de la vérification 2FA.' }, { status: 500 });
  }
}
